// Needs a local node with the attestation program: see README. Skips itself when there is none.
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSigner } from "@solana/kit";
import { fund, rpc, skip } from "./local.js";
import { read, record, setup, wanted } from "../src/record.js";
import { nonceOf } from "../src/schema.js";
import { patient } from "../src/rpc.js";

const NOW = Date.UTC(2026, 11, 7, 12) / 1000;
const alarm = { t: 1796572260, v: 20, med: 9.8, score: 57, limit: 10, without: 10.6, market: { chance: 0.0052 } };
const running = { updated: NOW, rule: { version: "neighbours-4" }, cities: [{ icao: "KORD", fahrenheit: true, today: null, yesterday: { day: "2026-12-06", final: false, status: "unusual", high: { t: alarm.t, v: 20 }, alarm } }] };
const line = (icao, status, extra = {}) => ({ icao, day: "2026-12-06", status, settlesAt: 51, unit: "F", alarm: null, dataHash: "ab".repeat(32), rule: "neighbours-4", ...extra });

test("the address of a verdict depends on station and day only", () => { assert.equal(nonceOf("KORD", "2026-12-06"), nonceOf("KORD", "2026-12-06")); assert.notEqual(nonceOf("KORD", "2026-12-06"), nonceOf("KORD", "2026-12-07")); });

test("a final verdict wins over a running alert, and old days are left out", () => {
  const list = wanted([line("KORD", "unusual", { settlesAt: 68, alarm }), line("KMIA", "normal"), { ...line("KMIA", "normal"), day: "2026-11-01" }], running, NOW);
  assert.deepEqual(list.map((i) => [i.icao, i.data.final]), [["KORD", true], ["KMIA", true]]);
});
test("an instant alert is recorded as not final, under its own rule name", () => {
  const now = structuredClone(running); now.cities[0].yesterday.alarm.instant = true;
  assert.deepEqual([running, now].map((x) => wanted([], x, NOW)[0].data).map((d) => [d.rule, d.final, d.settles_at, d.settles_without]), [["neighbours-4", false, 68, 51], ["jump-1", false, 68, 51]]);
});

test("alert, then final verdict, then nothing can change it", { skip }, async () => {
  const [authority, publisher, stranger] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
  await Promise.all([authority, publisher, stranger].map((k) => fund(k.address)));
  assert.equal((await setup(rpc, authority, publisher.address)).done.length, 2); assert.equal((await setup(rpc, authority, publisher.address)).done.length, 0);
  const go = (verdicts, status, key = publisher) => record(rpc, authority.address, key, wanted(verdicts, status, NOW)), get = () => read(rpc, authority.address, "KORD", "2026-12-06");

  assert.equal((await get()).missing, true);
  const first = await go([], running); assert.deepEqual(first.failed, []); assert.equal(first.written.length, 1);
  let v = await get(); assert.deepEqual([v.day, v.status, v.final, v.settles_at, v.settles_without, v.market_bps, v.station, v.reading_at], [20261206, 2, false, 68, 51, 52, "KORD", BigInt(alarm.t)]);
  assert.equal((await go([], running)).kept, 1);

  const second = await go([line("KORD", "unusual", { settlesAt: 68, alarm }), line("KMIA", "normal")], running); assert.deepEqual(second.failed, []); assert.equal(second.written.length, 2);
  v = await get(); assert.equal(v.final, true); assert.equal(Buffer.from(v.data_hash).toString("hex"), "ab".repeat(32));

  const third = await go([line("KORD", "normal")], null); assert.equal(third.written.length, 0); assert.equal((await get()).status, 2);
  const forged = await go([line("KATL", "normal")], null, stranger); assert.equal(forged.written.length, 0); assert.equal(forged.failed.length, 1);
});
test("waits and asks again when the node says there were too many requests, and gives up on other errors", async () => {
  const fail = (statusCode) => Object.assign(new Error("HTTP"), { context: { statusCode } }); let calls = 0;
  assert.equal(await patient(async () => { if (++calls < 3) throw fail(429); return "ok"; }, 1)({}), "ok"); assert.equal(calls, 3);
  await assert.rejects(patient(async () => { calls++; throw fail(500); }, 1)({})); assert.equal(calls, 4);
  await assert.rejects(patient(async () => { throw fail(429); }, 1, 2)({}));
});
