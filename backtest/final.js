// Rule "neighbours-2": learned and calibrated on 2025 only, then tested on 2026.
// Chosen on 2025 (explore.js, explore2.js) and committed before this file was first run on 2026.
import { AROUND, CITIES, attack, deciders, load, rng, stats, zoneOf } from "./lab.js";
import { fit, surprise } from "./model.js";
import { median } from "../src/detector.js";
const BUDGET = 4, half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2;
const jobs = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, zoneOf(c), [`y25_${AROUND[c].icao}.csv`], [`c_${AROUND[c].icao}.csv`]]);
jobs.push(["Paris CDG", "LFPG", "Europe/Paris", ["2025a.csv", "2025b.csv"], ["2026.csv"]], ["Paris Le Bourget", "LFPB", "Europe/Paris", ["2025a.csv", "2025b.csv"], ["2026.csv"]]);
const UNSEEN = ["Miami", "Denver"];     // not used while choosing the rule
export function dayScore(S, M, d) {
  const all = deciders(S, S.V, d); let top = -99, at = null;
  for (const i of all) { const z = surprise(S, M, S.V, d, i, all); if (!z || z.wide === null) continue; const s = (z.close ?? z.gap ?? z.wide) + z.wide; if (s > top) { top = s; at = i; } }
  return { top, at };
}
const data = [];
for (const [city, icao, zone, before, after] of jobs) {
  const S = load(before, icao, zone), cross = [0, 1].map((h) => fit(S, S.days.filter((d) => half(d) !== h))), M = fit(S, S.days);
  if (!M || cross.includes(null)) { console.log("skipped", city, S.days.length); continue; }
  const natural = S.days.map((d) => dayScore(S, cross[half(d)], d).top).sort((a, b) => b - a);
  data.push({ city, M, natural, T: load(after, icao, zone, S.ids) });
}
const cut = (list) => list[Math.round((BUDGET * list.length) / 365)], shared = cut(data.flatMap((s) => s.natural).sort((a, b) => b - a));
const TESTS = ["spike", "hour", "slow"].flatMap((k) => [1, 2, 3, 4].map((n) => [k, n]));
const report = {};
for (const s of data) {
  const limit = (cut(s.natural) + shared) / 2, T = s.T;
  const RULE = { old: (d) => deciders(T, T.V, d).some((i) => (stats(T, T.V, d, i)?.before ?? -9) >= 3), new: (d) => dayScore(T, s.M, d).top > limit };
  s.limit = limit;
  for (const [name, fires] of Object.entries(RULE)) {
    const r = ((report[name] ??= {})[s.city] = { days: T.days.length, alerts: T.days.filter(fires).map((d) => d.day), hits: {} });
    TESTS.forEach(([kind, k], n) => { const random = rng(5000 + n), c = (r.hits[kind + k] = [0, 0]); for (const d of T.days) { if (r.alerts.includes(d.day)) continue; const a = attack(T, d, kind, k, random); if (a) { c[1]++; c[0] += fires(d); a.undo(); } } });
  }
}
const show = (title, pick) => {
  console.log(`\n${title}\n${"".padEnd(6)}${TESTS.map(([a, b]) => `${a}+${b}`.padStart(8)).join("")}   alerts/yr median mean max`);
  for (const name of ["old", "new"]) {
    const cs = Object.entries(report[name]).filter(([c]) => pick(c)).map(([, r]) => r), rate = cs.map((r) => (365 * r.alerts.length) / r.days);
    console.log(name.padEnd(6) + TESTS.map(([a, b]) => { const h = cs.reduce((x, r) => x + r.hits[a + b][0], 0), n = cs.reduce((x, r) => x + r.hits[a + b][1], 0); return `${((100 * h) / n).toFixed(0)}%`.padStart(8); }).join("") + `${median(rate).toFixed(1).padStart(12)} ${(rate.reduce((a, b) => a + b) / rate.length).toFixed(1).padStart(6)} ${Math.max(...rate).toFixed(0).padStart(3)}`);
  }
};
show(`2026, all ${data.length} stations`, () => true);
show("2026, Miami and Denver only (never used while choosing the rule)", (c) => UNSEEN.includes(c));
console.log("\nalerts per station, old / new:", data.map((s) => `${s.city} ${report.old[s.city].alerts.length}/${report.new[s.city].alerts.length} (+2: ${((100 * report.new[s.city].hits.spike2[0]) / report.new[s.city].hits.spike2[1]).toFixed(0)}%)`).join(", "));
console.log("Paris CDG alerts, new rule:", report.new["Paris CDG"].alerts.join(", "));
