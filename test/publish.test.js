import test from "node:test";
import assert from "node:assert/strict";
import { feed, history, latest } from "../src/publish.js";

const t = Date.UTC(2026, 11, 6, 15, 51) / 1000, alarm = { t, v: 20, med: 9.8, score: 57, limit: 10, without: 10.6, market: { chance: 0.0052, unlikely: true } };
const status = { updated: t + 7200, rule: { version: "neighbours-4" }, cities: [
  { icao: "KORD", city: "Chicago", fahrenheit: true, today: { day: "2026-12-06", final: false, status: "unusual", high: { t, v: 20 }, alarm }, yesterday: null },
  { icao: "LFPB", city: "Paris", fahrenheit: false, today: null, yesterday: null }] };
const done = { icao: "KORD", city: "Chicago", day: "2026-12-06", status: "unusual", settlesAt: 68, unit: "F", alarm, rule: "neighbours-4", dataHash: "ab", recordedAt: t + 50000 };

test("the API speaks the market's units and links the on-chain record", () => {
  const s = latest(status, { network: "devnet", records: { KORD: { "2026-12-06": "ADDRESS" } } }).stations;
  assert.deepEqual(s[0].today, { day: "2026-12-06", status: "unusual", final: false, high: 68, alert: { at: "2026-12-06T15:51:00Z", read: 68, neighbours: 50, highWithout: 51, marketChanceBefore: 0.0052, instant: false }, record: "ADDRESS" });
  assert.equal(s[1].today, null); assert.equal(latest(status, null).stations[0].today.record, null);
});

test("history leaves out days older than a month", () => {
  assert.deepEqual(history([{ ...done, day: "2026-10-01" }, done], status, null).verdicts.map((v) => v.day), ["2026-12-06"]);
});

test("the feed keeps one entry per station and day, and the final verdict replaces the running alert", () => {
  const running = feed([], status), final = feed([done], status), id = "<id>https://tomiyato.github.io/stationwatch/#KORD/2026-12-06</id>";
  assert.ok(running.includes(id) && running.includes("this can change")); assert.ok(final.includes(id) && final.includes("verdict is final"));
  assert.equal(final.split("<entry>").length, 2); assert.equal(feed([], { ...status, cities: [] }).split("<entry>").length, 1);
});

test("text in the feed is escaped", () => { assert.ok(feed([{ ...done, city: "A & <B>" }], { ...status, cities: [] }).includes("A &amp; &lt;B&gt;")); });

test("an instant alert is marked in the API and the feed says it still waits", () => {
  const now = structuredClone(status); now.cities[0].today.alarm.instant = true;
  assert.equal(latest(now, null).stations[0].today.alert.instant, true);
  assert.ok(feed([], now).includes("The next one will confirm or withdraw it"));
});
