//! An example market on one day's high at one weather station. It pays from its own balance, but asks StationWatch first:
//!
//! * no final verdict yet: nothing happens, try again later;
//! * the day looks normal: pay at once;
//! * one reading looks wrong, but the answer is the same with and without it: pay at once;
//! * one reading looks wrong and it decides the answer: hold the payout for the arbiter.
//!
//! If no verdict arrives before the deadline, the arbiter may decide too, so money can never be stuck because StationWatch is down.
//! This is a demonstration, not an audited product.
#![no_std]
use pinocchio::{cpi::{Seed, Signer}, error::ProgramError, no_allocator, nostd_panic_handler, program_entrypoint, sysvars::{clock::Clock, rent::Rent, Sysvar}, AccountView, Address, ProgramResult};
use pinocchio_system::instructions::CreateAccount;

program_entrypoint!(process);
no_allocator!();
nostd_panic_handler!();

/// The Solana Attestation Service, 22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG.
const ATTESTATIONS: Address = Address::from_str_const("22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG");
const SIZE: usize = 232;
const OPEN: u8 = 1; const PAID: u8 = 2; const HELD: u8 = 3;
const OVER: u8 = 1; const UNDER: u8 = 2;

#[repr(u32)]
enum Refusal { NotOurMarket = 1, WrongState, WrongAccount, NotAVerdict, WrongVerdict, NotFinal, TooEarly }
impl From<Refusal> for ProgramError { fn from(e: Refusal) -> Self { ProgramError::Custom(e as u32) } }
fn need(ok: bool, e: Refusal) -> ProgramResult { if ok { Ok(()) } else { Err(e.into()) } }

fn bytes<const N: usize>(d: &[u8], at: usize) -> Result<[u8; N], ProgramError> {
    d.get(at..at + N).and_then(|s| s.try_into().ok()).ok_or(ProgramError::InvalidInstructionData)
}

// Market account: state 0, bump 1, outcome 2, day 4, threshold 8, station 10, stake 16, deadline 24, then seven 32-byte fields.
const CREATOR: usize = 32; const CREDENTIAL: usize = 64; const SCHEMA: usize = 96;
const PAY_OVER: usize = 128; const PAY_UNDER: usize = 160; const ARBITER: usize = 192; const ID: usize = 224;

fn process(program: &Address, accounts: &mut [AccountView], data: &[u8]) -> ProgramResult {
    match data.split_first() {
        Some((0, rest)) => open(program, accounts, rest),
        Some((1, _)) => settle(program, accounts),
        Some((2, rest)) => resolve(program, accounts, rest),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

/// data: id u64, day u32 (20261206), threshold i16, station [4], stake u64, deadline i64
fn open(program: &Address, accounts: &mut [AccountView], d: &[u8]) -> ProgramResult {
    let [creator, market, credential, schema, over, under, arbiter, ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
    if !creator.is_signer() { return Err(ProgramError::MissingRequiredSignature); }
    let id: [u8; 8] = bytes(d, 0)?; let stake = u64::from_le_bytes(bytes(d, 18)?);
    let (address, bump) = Address::find_program_address(&[b"market", creator.address().as_ref(), &id], program);
    need(market.address() == &address, Refusal::WrongAccount)?;
    let bump = [bump];
    let seeds = [Seed::from(b"market"), Seed::from(creator.address().as_ref()), Seed::from(&id), Seed::from(&bump)];
    let lamports = Rent::get()?.try_minimum_balance(SIZE)?.checked_add(stake).ok_or(ProgramError::ArithmeticOverflow)?;
    CreateAccount { from: creator, to: market, lamports, space: SIZE as u64, owner: program }.invoke_signed(&[Signer::from(&seeds)])?;
    let mut m = market.try_borrow_mut()?;
    m[0] = OPEN; m[1] = bump[0];
    m[4..8].copy_from_slice(&bytes::<4>(d, 8)?); m[8..10].copy_from_slice(&bytes::<2>(d, 12)?); m[10..14].copy_from_slice(&bytes::<4>(d, 14)?);
    m[16..24].copy_from_slice(&stake.to_le_bytes()); m[24..32].copy_from_slice(&bytes::<8>(d, 26)?);
    for (at, a) in [(CREATOR, &*creator), (CREDENTIAL, &*credential), (SCHEMA, &*schema), (PAY_OVER, &*over), (PAY_UNDER, &*under), (ARBITER, &*arbiter)] { m[at..at + 32].copy_from_slice(a.address().as_ref()); }
    m[ID..ID + 8].copy_from_slice(&id);
    Ok(())
}

struct Verdict { status: u8, is_final: bool, high: i16, without: i16 }

/// Read the StationWatch record and make sure it is the one this market asked for.
fn verdict(record: &AccountView, m: &[u8]) -> Result<Verdict, ProgramError> {
    // Only the attestation program can write such an account, and it only lets StationWatch's own keys use this credential.
    need(record.owned_by(&ATTESTATIONS), Refusal::NotAVerdict)?;
    let a = record.try_borrow()?;
    need(a.len() >= 166 && a[0] == 2 && a[33..65] == m[CREDENTIAL..CREDENTIAL + 32] && a[65..97] == m[SCHEMA..SCHEMA + 32], Refusal::NotAVerdict)?;
    let v = &a[101..];                                       // the data follows its 4-byte length
    need(v[0..4] == m[4..8] && v[57..61] == 4u32.to_le_bytes() && v[61..65] == m[10..14], Refusal::WrongVerdict)?;
    Ok(Verdict { status: v[4], is_final: v[5] == 1, high: i16::from_le_bytes(bytes(v, 7)?), without: i16::from_le_bytes(bytes(v, 9)?) })
}

/// Anybody may call this; the result depends only on the record.
fn settle(program: &Address, accounts: &mut [AccountView]) -> ProgramResult {
    let [market, record, over, under, ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
    need(market.owned_by(program) && market.data_len() == SIZE, Refusal::NotOurMarket)?;
    let (outcome, stake) = {
        let mut m = market.try_borrow_mut()?;
        need(m[0] == OPEN, Refusal::WrongState)?;
        need(over.address().as_ref() == &m[PAY_OVER..PAY_OVER + 32] && under.address().as_ref() == &m[PAY_UNDER..PAY_UNDER + 32], Refusal::WrongAccount)?;
        let v = verdict(record, &m)?;
        need(v.is_final, Refusal::NotFinal)?;
        let threshold = i16::from_le_bytes(bytes(&m, 8)?);
        let side = |high: i16| if high >= threshold { OVER } else { UNDER };
        let sure = v.status == 1 || (v.status == 2 && side(v.high) == side(v.without));
        if !sure { m[0] = HELD; return Ok(()); }
        m[0] = PAID; m[2] = side(v.high);
        (m[2], u64::from_le_bytes(bytes(&m, 16)?))
    };
    pay(market, if outcome == OVER { over } else { under }, stake)
}

/// data: outcome u8. Only for a held payout, or when no verdict came before the deadline.
fn resolve(program: &Address, accounts: &mut [AccountView], d: &[u8]) -> ProgramResult {
    let [arbiter, market, winner, ..] = accounts else { return Err(ProgramError::NotEnoughAccountKeys) };
    if !arbiter.is_signer() { return Err(ProgramError::MissingRequiredSignature); }
    need(market.owned_by(program) && market.data_len() == SIZE, Refusal::NotOurMarket)?;
    let stake = {
        let mut m = market.try_borrow_mut()?;
        need(arbiter.address().as_ref() == &m[ARBITER..ARBITER + 32], Refusal::WrongAccount)?;
        let at = match d.first() { Some(&OVER) => PAY_OVER, Some(&UNDER) => PAY_UNDER, _ => return Err(ProgramError::InvalidInstructionData) };
        need(winner.address().as_ref() == &m[at..at + 32], Refusal::WrongAccount)?;
        need(m[0] == HELD || m[0] == OPEN, Refusal::WrongState)?;
        if m[0] == OPEN { need(Clock::get()?.unix_timestamp > i64::from_le_bytes(bytes(&m, 24)?), Refusal::TooEarly)?; }
        m[0] = PAID; m[2] = d[0];
        u64::from_le_bytes(bytes(&m, 16)?)
    };
    pay(market, winner, stake)
}

fn pay(market: &mut AccountView, to: &mut AccountView, stake: u64) -> ProgramResult {
    let (left, sum) = (market.lamports().checked_sub(stake), to.lamports().checked_add(stake));
    market.set_lamports(left.ok_or(ProgramError::InsufficientFunds)?);
    to.set_lamports(sum.ok_or(ProgramError::ArithmeticOverflow)?);
    Ok(())
}
