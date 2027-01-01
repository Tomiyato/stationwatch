import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { dayFormatter } from "../src/detector.js";
import { judge } from "../src/collect.js";
import { jump } from "../src/jump.js";
import { hourFormatter, prepare } from "../src/rule.js";
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const paris = read("fixtures/paris-april-2026.json"), MODELS = read("../src/models.json"), LIMITS = read("../src/jump-limits.json"), day = dayFormatter("Europe/Paris"), at = (...a) => Date.UTC(2026, 3, ...a) / 1000;
/** What the page would say at a moment: only readings taken by then exist. */
function live(data, now, icao = "LFPG", skip = []) {
  const cut = (s) => (s ?? []).filter(([t]) => t <= now), near = MODELS[icao].neighbours.filter((k) => !skip.includes(k)).map((k) => cut(data[k]));
  const S = prepare({ readings: cut(data[icao]), near, localDay: day, localHour: hourFormatter("Europe/Paris"), fahrenheit: false }), d = S.days.at(-1);
  return { ...judge(S, MODELS[icao], d.day, false, 1800, { near, limit: LIMITS[icao] }), S, near, d };
}

test("both reported Paris jumps raise an instant alert with the reading itself", () => {
  for (const [now, v] of [[at(6, 17), 21], [at(15, 19, 30), 22]]) {
    const r = live(paris, now); assert.equal(r.status, "unusual"); assert.deepEqual([r.alarm.instant, r.alarm.t, r.alarm.v, r.alarm.without], [true, now, v, 18]);
  }
});
test("the next reading hands the alert over to the main rule", () => {
  const r = live(paris, at(15, 20)); assert.equal(r.status, "unusual"); assert.equal(r.alarm.instant, undefined); assert.equal(r.alarm.v, 22);
});
test("an instant alert is withdrawn when the neighbours follow", () => {
  const warm = structuredClone(paris); for (const [k, s] of Object.entries(warm)) for (const r of s) if (r[0] >= (k === "LFPG" ? at(10, 16) : at(10, 16, 21))) r[1] += 4;
  assert.equal(live(warm, at(10, 16)).alarm?.instant, true); assert.equal(live(warm, at(10, 16, 30)).alarm, null);
});
test("no other reading of these days raises an instant alert", () => {
  const near = MODELS.LFPG.neighbours.map((k) => paris[k] ?? []), S = prepare({ readings: paris.LFPG, near, localDay: day, localHour: hourFormatter("Europe/Paris"), fahrenheit: false }), hits = [];
  for (const d of S.days) for (let i = d.from; i < d.to; i++) if (jump(S, near, d, i, S.R[i].t)?.rise > LIMITS.LFPG) hits.push(S.R[i].t);
  assert.deepEqual(hits, [at(6, 17), at(15, 19, 30)]);
});
test("heat that reaches every station, a repeated high and too few neighbours raise no instant alert", () => {
  const hot = structuredClone(paris); for (const s of Object.values(hot)) for (const r of s) if (r[0] >= at(10, 14)) r[1] += 8;
  assert.equal(live(hot, at(10, 14)).alarm, null);
  const held = structuredClone(paris); held.LFPG.find(([t]) => t === at(15, 20))[1] = 22;
  const { S, near, d } = live(held, at(15, 20)); assert.equal(jump(S, near, d, d.to - 1), null);
  assert.equal(live(paris, at(15, 19, 30), "LFPG", MODELS.LFPG.neighbours.slice(3)).alarm, null);
});
test("a finished day never carries an instant alert", () => {
  const { S, near } = live(paris, at(15, 19, 30)), r = judge(S, MODELS.LFPG, "2026-04-15", true, 1800, { near, limit: 2.5 }); assert.ok(!r.alarm?.instant);
});
test("every judged station has a limit for instant alerts", () => { for (const k of Object.keys(MODELS)) assert.ok(LIMITS[k] >= 2.5 && LIMITS[k] < 6, k); });
