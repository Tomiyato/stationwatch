// Learned and calibrated on 2025 only, then tested on 2026.
// neighbours-2 was chosen on 2025 (explore.js, explore2.js) and committed before its single run on 2026.
// neighbours-3 adds the 2-degree safeguard, also chosen on 2025 (shared.js), but after the 2026 result of neighbours-2 was known.
import { AROUND, CITIES, attack, deciders, load, rng, stats, zoneOf } from "./lab.js";
import { cutoff, fit, limitFor } from "./model.js";
import { dayScore } from "../src/rule.js";
import { median } from "../src/detector.js";
const BUDGET = 4, half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2;
const jobs = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, zoneOf(c), [`y25_${AROUND[c].icao}.csv`], [`c_${AROUND[c].icao}.csv`]]);
jobs.push(["Paris CDG", "LFPG", "Europe/Paris", ["2025a.csv", "2025b.csv"], ["2026.csv"]], ["Paris Le Bourget", "LFPB", "Europe/Paris", ["2025a.csv", "2025b.csv"], ["2026.csv"]]);
const UNSEEN = ["Miami", "Denver"];     // not used while choosing the rule
const data = [];
for (const [city, icao, zone, before, after] of jobs) {
  const S = load(before, icao, zone), cross = [0, 1].map((h) => fit(S, S.days.filter((d) => half(d) !== h))), M = fit(S, S.days);
  if (!M || cross.includes(null)) { console.log("skipped", city, S.days.length); continue; }
  const natural = S.days.map((d) => dayScore(S, cross[half(d)], d).top).sort((a, b) => b - a);
  data.push({ city, M, natural, T: load(after, icao, zone, S.ids) });
}
const cut = (list) => cutoff(list, BUDGET), shared = cut(data.flatMap((s) => s.natural));
const TESTS = ["spike", "hour", "slow"].flatMap((k) => [1, 2, 3, 4].map((n) => [k, n]));
const report = {};
for (const s of data) {
  const limit = limitFor(cut(s.natural), shared), T = s.T;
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
const sum = (k) => data.reduce((a, s) => { const [h, n] = report.new[s.city].hits[k]; return [a[0] + h, a[1] + n]; }, [0, 0]);
console.log("station-days:", data.reduce((a, s) => a + s.T.days.length, 0), "| exact +4 spike:", sum("spike4").join(" of "));
