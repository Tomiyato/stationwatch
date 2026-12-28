import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { analyse, bucket, dayFormatter } from "../src/detector.js";
import { isRoutine, temperature } from "../src/metar.js";
import { judge } from "../src/collect.js";
import { chanceBefore, slug, span } from "../src/market.js";
import { hourFormatter, prepare } from "../src/rule.js";

const paris = JSON.parse(fs.readFileSync(new URL("fixtures/paris-april-2026.json", import.meta.url)));
const day = dayFormatter("Europe/Paris");
const MODELS = JSON.parse(fs.readFileSync(new URL("../src/models.json", import.meta.url)));
const verdict = (data, date, icao = "LFPG", settled = true) => {
  const S = prepare({ readings: data[icao], near: MODELS[icao].neighbours.map((k) => data[k] ?? []), localDay: day, localHour: hourFormatter("Europe/Paris"), fahrenheit: false });
  return judge(S, MODELS[icao], date, settled, 1800);
};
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

test("new rule: both reported Paris days are unusual, with the numbers behind them", () => {
  const a = verdict(paris, "2026-04-06"), b = verdict(paris, "2026-04-15");
  assert.deepEqual([a.status, b.status], ["unusual", "unusual"]);
  assert.deepEqual([b.final, b.high.v, b.alarm.v, b.alarm.med, b.alarm.without], [true, 22, 22, 16, 18]);
});

test("new rule: Le Bourget is normal on both days", () => {
  assert.deepEqual(["2026-04-06", "2026-04-15"].map((d) => verdict(paris, d, "LFPB").status), ["normal", "normal"]);
});

test("new rule: warmth held for an hour is caught too", () => {
  const held = structuredClone(paris), t0 = Date.UTC(2026, 3, 10, 18) / 1000, high = Math.max(...held.LFPG.filter(([t]) => day(t) === "2026-04-10").map((r) => r[1]));
  assert.equal(verdict(paris, "2026-04-10").status, "normal");
  for (const r of held.LFPG) if (r[0] >= t0 && r[0] <= t0 + 3600) r[1] = high + 3;
  assert.equal(verdict(held, "2026-04-10").status, "unusual");
});

test("new rule: a heatwave that every station feels is normal", () => {
  const hot = structuredClone(paris), t0 = Date.UTC(2026, 3, 10, 14) / 1000;
  for (const s of Object.values(hot)) for (const r of s) if (r[0] >= t0 && r[0] < t0 + 7200) r[1] += 8;
  assert.equal(verdict(hot, "2026-04-10").status, "normal");
});

test("no verdict with fewer than four neighbours", () => {
  const few = Object.fromEntries(["LFPG", "LFPB", "LFPO", "LFPV"].map((k) => [k, paris[k]]));
  assert.equal(verdict(few, "2026-04-15").status, "insufficient");
});

test("a sensor that falls silent is reported as not enough data", () => {
  const gap = { ...paris, LFPG: paris.LFPG.filter(([t]) => day(t) !== "2026-04-10" || new Date(t * 1000).getUTCHours() < 8) };
  assert.equal(verdict(gap, "2026-04-10").status, "insufficient");
});

test("the newest reading waits for the next one before raising an alert", () => {
  const cut = Object.fromEntries(Object.entries(paris).map(([k, v]) => [k, v.filter(([t]) => t <= Date.UTC(2026, 3, 15, 19, 30) / 1000)]));
  assert.equal(verdict(cut, "2026-04-15", "LFPG", false).status, "normal");
  const later = Object.fromEntries(Object.entries(paris).map(([k, v]) => [k, v.filter(([t]) => t <= Date.UTC(2026, 3, 15, 20) / 1000)]));
  assert.equal(verdict(later, "2026-04-15", "LFPG", false).status, "unusual");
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

test("every trained station has a sane threshold, the live neighbours it was trained on, and finite weights", () => {
  for (const [icao, m] of Object.entries(MODELS)) {
    for (const x of [m.limit, m.runningLimit]) assert.ok(x > 4 && x < 30, `${icao} threshold ${x}`);
    assert.ok(m.high.w.length === m.neighbours.length + 3 && m.high.sd > 0 && m.high.w.every(Number.isFinite), icao);
    assert.ok(m.neighbours.length >= 4 && !m.neighbours.includes(icao), icao);
    for (const v of Object.values(m.views)) assert.ok(v.w.length === m.neighbours.length + 1 && [...v.w, ...v.sd].every(Number.isFinite), icao);
  }
});

test("new rule: warming spread over three hours is caught", () => {
  const slow = structuredClone(paris), peak = Date.UTC(2026, 3, 10, 18) / 1000, high = Math.max(...slow.LFPG.filter(([t]) => day(t) === "2026-04-10").map((r) => r[1]));
  const add = high + 3 - slow.LFPG.find(([t]) => t === peak)[1];
  for (const r of slow.LFPG) if (r[0] <= peak && r[0] > peak - 10800) r[1] += add * (1 - (peak - r[0]) / 10800);
  assert.equal(verdict(slow, "2026-04-10").status, "unusual");
});

test("market ranges and addresses are read correctly", () => {
  assert.deepEqual(["48-49°F", "48°F to 49°F", "56°F or higher", "37°F or below", "-6°C", "-6°C or below", "-1-0°F"].map(span), [[48, 49], [48, 49], [56, Infinity], [-Infinity, 37], [-6, -6], [-Infinity, -6], [-1, 0]]);
  assert.equal(slug("Los Angeles", "2026-12-08"), "highest-temperature-in-los-angeles-on-december-8-2026");
});

test("market chance adds the ranges above and ignores prices from the last hour", () => {
  const t = 100000, r = [{ lo: -Infinity, hi: 49 }, { lo: 50, hi: 51, p: [[t - 5000, 0.9], [t - 600, 0.1]] }, { lo: 52, hi: Infinity, p: [[t - 5000, 0.02], [t - 600, 0.9]] }];
  assert.equal(chanceBefore(r, 20, true, t).chance, 0.02);           // 68 F
  assert.equal(chanceBefore(r, 10, true, t).chance, 0.92);           // 50 F
  assert.equal(chanceBefore(r, 5, true, t), null);                   // no price known
  const quiet = [{ lo: -Infinity, hi: 49, p: [[t - 5000, 0.2]] }, { lo: 50, hi: 51, p: [[t - 5000, 0.77]] }, { lo: 52, hi: Infinity, p: [] }];
  assert.ok(Math.abs(chanceBefore(quiet, 20, true, t).chance - 0.03) < 1e-9);       // nobody traded the top range: what is left over
});
