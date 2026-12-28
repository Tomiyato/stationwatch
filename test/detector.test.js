import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { analyse, bucket, dayFormatter } from "../src/detector.js";
import { isRoutine, temperature } from "../src/metar.js";
import { judge } from "../src/collect.js";

const paris = JSON.parse(fs.readFileSync(new URL("fixtures/paris-april-2026.json", import.meta.url)));
const day = dayFormatter("Europe/Paris");
const run = (data, station = "LFPG") => analyse({ readings: data[station], neighbours: Object.keys(data).filter((k) => k !== station).map((k) => data[k]), localDay: day });

test("flags both reported Paris days and no other day around them", () => {
  assert.deepEqual([...new Set(run(paris).alarms.map((a) => a.day))], ["2026-04-06", "2026-04-15"]);
});

test("neighbouring Le Bourget stays clean on the same days", () => {
  assert.equal(run(paris, "LFPB").alarms.length, 0);
});

test("says what the high would have been without the spike", () => {
  const a = run(paris).alarms.find((x) => x.day === "2026-04-15");
  assert.deepEqual([a.v, a.med, a.without], [22, 16, 18]);
});

test("a heatwave that every station feels is not unusual", () => {
  const hot = structuredClone(paris), t0 = Date.UTC(2026, 3, 10, 14) / 1000;
  for (const s of Object.values(hot)) for (const r of s) if (r[0] >= t0 && r[0] < t0 + 7200) r[1] += 8;
  assert.ok(!run(hot).alarms.some((a) => a.day === "2026-04-10"));
});

test("never raises an alarm with fewer than four neighbours", () => {
  const few = Object.fromEntries(["LFPG", "LFPB", "LFPO", "LFPV"].map((k) => [k, paris[k]]));
  const r = run(few);
  assert.equal(r.alarms.length, 0);
  assert.equal(judge(r.points, r.alarms, "2026-04-15", true, r.step).status, "insufficient");
});

test("a silent sensor is reported as not enough data, not as normal", () => {
  const gap = { ...paris, LFPG: paris.LFPG.filter(([t]) => day(t) !== "2026-04-10" || new Date(t * 1000).getUTCHours() < 8) };
  const r = run(gap);
  assert.equal(judge(r.points, r.alarms, "2026-04-10", true, r.step).status, "insufficient");
});

test("market rounding: halves go up, also below zero, and in Fahrenheit", () => {
  assert.deepEqual([13.9, 17.4, 16.5, -1.7, -8.5].map((x) => bucket(x)), [14, 17, 17, -2, -8]);
  assert.equal(bucket(21.1, true), 70);
});

test("reads tenths from the T group and falls back to the body", () => {
  assert.equal(temperature({ temp: 14, rawOb: "METAR KLGA 280151Z 14/13 A3000 RMK AO2 SLP1 T01390133" }), 13.9);
  assert.equal(temperature({ temp: -2, rawOb: "METAR KORD 280151Z M02/M02 A3000 RMK AO2 T10171022" }), -1.7);
  assert.equal(temperature({ temp: 18, rawOb: "METAR LFPB 280500Z AUTO 18/12 Q1021" }), 18);
  assert.equal(temperature({ rawOb: "METAR LFPB 280500Z AUTO ///// Q1021" }), null);
});

test("special reports do not count", () => {
  assert.equal(isRoutine({ metarType: "SPECI", rawOb: "SPECI KLGA 280205Z" }), false);
  assert.equal(isRoutine({ metarType: "METAR", rawOb: "METAR KLGA 280151Z" }), true);
});

test("the finished day gets an unusual verdict with the numbers behind it", () => {
  const r = run(paris), v = judge(r.points, r.alarms, "2026-04-15", true, r.step);
  assert.equal(v.status, "unusual");
  assert.deepEqual([v.final, v.high.v, v.alarm.v, v.alarm.without], [true, 22, 22, 18]);
  assert.equal(judge(r.points, r.alarms, "2026-04-14", true, r.step).status, "normal");
});
