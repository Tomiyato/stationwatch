// Talk to the example market program: open, settle, resolve, read.
import { AccountRole, fetchEncodedAccount, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress } from "@solana/kit";
const SYSTEM = "11111111111111111111111111111111", enc = (a) => Buffer.from(getAddressEncoder().encode(a)), dec = (b) => getAddressDecoder().decode(b);
const w = (address) => ({ address, role: AccountRole.WRITABLE }), r = (address) => ({ address, role: AccountRole.READONLY });
const id8 = (id) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(id)); return b; };
export const STATES = [null, "open", "paid", "held"], OUTCOMES = [null, "over", "under"];
export const REFUSALS = [null, "not our market", "wrong state", "wrong account", "not a verdict", "wrong verdict", "not final", "too early"];
export const marketAddress = async (program, creator, id) => (await getProgramDerivedAddress({ programAddress: program, seeds: ["market", enc(creator), id8(id)] }))[0];

export async function open(program, creator, { id, icao, day, threshold, stake, deadline, credential, schema, over, under, arbiter }) {
  const d = Buffer.alloc(35); d[0] = 0; d.writeBigUInt64LE(BigInt(id), 1); d.writeUInt32LE(Number(day.replaceAll("-", "")), 9); d.writeInt16LE(threshold, 13); d.write(icao, 15, "latin1");
  d.writeBigUInt64LE(BigInt(stake), 19); d.writeBigInt64LE(BigInt(deadline), 27);
  return { programAddress: program, data: d, accounts: [{ address: creator.address, role: AccountRole.WRITABLE_SIGNER, signer: creator }, w(await marketAddress(program, creator.address, id)), r(credential), r(schema), r(over), r(under), r(arbiter), r(SYSTEM)] };
}
export const settle = (program, market, verdict, over, under) => ({ programAddress: program, data: Uint8Array.of(1), accounts: [w(market), r(verdict), w(over), w(under)] });
export const resolve = (program, arbiter, market, outcome, winner) => ({ programAddress: program, data: Uint8Array.of(2, OUTCOMES.indexOf(outcome)), accounts: [{ address: arbiter.address, role: AccountRole.READONLY_SIGNER, signer: arbiter }, w(market), w(winner)] });

export async function readMarket(rpc, address) {
  const a = await fetchEncodedAccount(rpc, address, { commitment: "confirmed" }); if (!a.exists) return null;
  const d = Buffer.from(a.data);
  return { state: STATES[d[0]], outcome: OUTCOMES[d[2]], day: d.readUInt32LE(4), threshold: d.readInt16LE(8), icao: d.toString("latin1", 10, 14), stake: d.readBigUInt64LE(16), deadline: d.readBigInt64LE(24),
    over: dec(d.subarray(128, 160)), under: dec(d.subarray(160, 192)), arbiter: dec(d.subarray(192, 224)) };
}
