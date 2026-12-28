// The example market against a local node. PAYOUT_PROGRAM is the address the program was deployed to.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSigner } from "@solana/kit";
import { fund, rpc, skip as down } from "./local.js";
import { send } from "../src/rpc.js";
import { record, setup } from "../src/record.js";
import { fromFinal } from "../src/schema.js";
import { REFUSALS, marketAddress, open, readMarket, resolve, settle } from "../src/market.js";

const PROGRAM = process.env.PAYOUT_PROGRAM, skip = down || (PROGRAM ? false : "PAYOUT_PROGRAM not set"), STAKE = 50_000_000n;
const day = "2026-12-06", soon = Math.floor(Date.now() / 1000) + 86400; let k, at, other;
const line = (icao, status, high, without) => ({ icao, day, status, settlesAt: high, unit: "F", dataHash: "ab".repeat(32), rule: "neighbours-4", alarm: status === "unusual" ? { t: 1796572260, without: (without - 32) / 1.8 } : null });
const put = async (list, final = true) => { const r = await record(rpc, k.authority.address, k.publisher, list.map((v) => ({ icao: v.icao, day: v.day, data: { ...fromFinal(v), final } }))); assert.deepEqual(r.failed, []); };
let next = 1;
const make = async (icao, threshold, deadline = soon, on = day) => { const id = next++, m = await marketAddress(PROGRAM, k.creator.address, id);
  await send(rpc, k.creator, [await open(PROGRAM, k.creator, { id, icao, day: on, threshold, stake: STAKE, deadline, credential: at.credential, schema: at.schema, over: k.over.address, under: k.under.address, arbiter: k.arbiter.address })]); return m; };
const pay = async (m, icao, extra = {}) => send(rpc, k.creator, [settle(PROGRAM, m, extra.record ?? (await at.verdict(icao, day)), extra.over ?? k.over.address, extra.under ?? k.under.address)]);
const refused = async (job, why) => { try { await job; } catch (e) { const text = `${e.message} ${JSON.stringify(e.context ?? {}, (_, v) => (typeof v === "bigint" ? Number(v) : v))} ${e.cause?.message ?? ""}`, code = REFUSALS.indexOf(why); assert.match(text, new RegExp(`custom program error: (#|0x)?${code}\\b|"code":${code}\\b|Custom":${code}\\b`), text); return; } assert.fail(`expected a refusal: ${why}`); };
const money = async (who) => (await rpc.getBalance(who.address, { commitment: "confirmed" }).send()).value;

before(async () => {
  if (skip) return;
  const names = ["authority", "publisher", "creator", "over", "under", "arbiter", "fake", "fakePublisher"]; k = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await generateKeyPairSigner()])));
  for (const n of names) await fund(k[n].address);
  at = await setup(rpc, k.authority, k.publisher.address); other = await setup(rpc, k.fake, k.fakePublisher.address);
});

test("a normal day pays at once, to the right side, exactly once", { skip }, async () => {
  await put([line("KMIA", "normal", 84)]); const a = await make("KMIA", 84), b = await make("KMIA", 85), was = [await money(k.over), await money(k.under)];
  await pay(a, "KMIA"); await pay(b, "KMIA");
  assert.deepEqual([(await readMarket(rpc, a)).outcome, (await readMarket(rpc, b)).outcome], ["over", "under"]);
  assert.deepEqual([(await money(k.over)) - was[0], (await money(k.under)) - was[1]], [STAKE, STAKE]);
  await refused(pay(a, "KMIA"), "wrong state");
});

test("Chicago, 6 December 2026: the faulty 68 °F reading holds the 62 °F market and nothing else", { skip }, async () => {
  await put([line("KORD", "unusual", 68, 51)]); const hot = await make("KORD", 62), mild = await make("KORD", 50), wild = await make("KORD", 70), was = await money(k.over);
  await pay(hot, "KORD"); assert.equal((await readMarket(rpc, hot)).state, "held"); assert.equal(await money(k.over), was);
  await pay(mild, "KORD"); assert.equal((await readMarket(rpc, mild)).outcome, "over"); await pay(wild, "KORD"); assert.equal((await readMarket(rpc, wild)).outcome, "under");
  await refused(pay(hot, "KORD"), "wrong state");
  await refused(send(rpc, k.creator, [resolve(PROGRAM, k.creator, hot, "over", k.over.address)]), "wrong account");
  await refused(send(rpc, k.arbiter, [resolve(PROGRAM, k.arbiter, hot, "under", k.over.address)]), "wrong account");
  const before = await money(k.under); await send(rpc, k.arbiter, [resolve(PROGRAM, k.arbiter, hot, "under", k.under.address)]);
  assert.equal((await money(k.under)) - before, STAKE); assert.equal((await readMarket(rpc, hot)).outcome, "under");
});

test("waits for the final verdict, and holds when the neighbours were silent", { skip }, async () => {
  const m = await make("KDEN", 60); await refused(pay(m, "KDEN"), "not a verdict");
  await put([line("KDEN", "unusual", 70, 55)], false); await refused(pay(m, "KDEN"), "not final");
  await put([line("KDEN", "insufficient", 70)]); await pay(m, "KDEN"); assert.equal((await readMarket(rpc, m)).state, "held");
});

test("refuses verdicts from somebody else, for another station or another day, and swapped winners", { skip }, async () => {
  const m = await make("KATL", 50), x = line("KATL", "normal", 40);
  const r = await record(rpc, k.fake.address, k.fakePublisher, [{ icao: "KATL", day, data: fromFinal(x) }]); assert.equal(r.written.length, 1);
  await refused(pay(m, "KATL", { record: await other.verdict("KATL", day) }), "not a verdict");
  await put([line("KSFO", "normal", 60)]); await refused(pay(m, "KATL", { record: await at.verdict("KSFO", day) }), "wrong verdict");
  await put([x]); await refused(pay(m, "KATL", { over: k.under.address, under: k.over.address }), "wrong account");
  const later = await make("KATL", 50, soon, "2026-12-07"); await refused(pay(later, "KATL"), "wrong verdict");
});

test("money is never stuck: after the deadline the arbiter may decide without a verdict", { skip }, async () => {
  const early = await make("KDAL", 50), late = await make("KDAL", 50, 1);
  await refused(send(rpc, k.arbiter, [resolve(PROGRAM, k.arbiter, early, "over", k.over.address)]), "too early");
  await send(rpc, k.arbiter, [resolve(PROGRAM, k.arbiter, late, "over", k.over.address)]); assert.equal((await readMarket(rpc, late)).state, "paid");
});
