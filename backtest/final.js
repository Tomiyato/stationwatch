// Learned and calibrated on 2025 only, then tested on 2026.
// neighbours-2 was chosen on 2025 (explore.js, explore2.js) and committed before its single run on 2026.
// neighbours-3 adds the 2-degree safeguard, also chosen on 2025 (shared.js), but after the 2026 result of neighbours-2 was known.
// neighbours-4 adds the expected high of the day and a separate threshold for running days, chosen on 2025 (see commit 3311321) with 2026 already seen.
import { AROUND, CITIES, attack, deciders, load, rng, stats, zoneOf } from "./lab.js";
import { running, setLimits, study } from "./model.js";
import { dayScore } from "../src/rule.js";
import { median } from "../src/detector.js";
const jobs = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, zoneOf(c), [`y25_${AROUND[c].icao}.csv`], [`c_${AROUND[c].icao}.csv`]]);
jobs.push(["Paris CDG", "LFPG", "Europe/Paris", ["2025a.csv", "2025b.csv"], ["2026.csv"]], ["Paris Le Bourget", "LFPB", "Europe/Paris", ["2025a.csv", "2025b.csv"], ["2026.csv"]]);
const UNSEEN = ["Miami", "Denver"];     // not used while choosing the rule
const data = [];
for (const [city, icao, zone, before, after] of jobs) {
  const S = load(before, icao, zone), learned = study(S);
  if (!learned) { console.log("skipped", city, S.days.length); continue; }
  data.push({ city, ...learned, T: load(after, icao, zone, S.ids) });
}
setLimits(data);
const TESTS = ["spike", "hour", "slow"].flatMap((k) => [1, 2, 3, 4].map((n) => [k, n]));
const report = {};
for (const s of data) {
  const T = s.T, M = s.model;
  const RULE = { old: (d) => deciders(T, T.V, d).some((i) => (stats(T, T.V, d, i)?.before ?? -9) >= 3), new: (d) => dayScore(T, M, d).top > M.limit };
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
console.log("station-days:", data.reduce((a, s) => a + s.T.days.length, 0), "| not caught:", TESTS.map(([a, b]) => { const [h, n] = sum(a + b); return `${a}+${b} ${n - h} of ${n}`; }).join(", "));

// What a visitor sees while the day is still running.
let shown = 0, days = 0; const LIVE = [["spike", 2], ["spike", 3], ["slow", 2], ["slow", 3]], caught = LIVE.map(() => [0, 0]), delay = [];
for (const s of data) {
  const T = s.T, M = s.model, odd = T.days.map((d) => running(T, M, d).some((r) => r.top > M.runningLimit));
  T.days.forEach((d, x) => { days++; shown += odd[x] || report.new[s.city].alerts.includes(d.day); });
  LIVE.forEach(([kind, k], n) => { const random = rng(6000 + n); T.days.forEach((d, x) => { if (odd[x] || x % 3) return; const a = attack(T, d, kind, k, random); if (!a) return; const hit = running(T, M, d, a.i + 1).find((r) => r.top > M.runningLimit); a.undo(); caught[n][1]++; if (hit) { caught[n][0]++; delay.push((T.R[hit.i].t - T.R[a.i].t) / 60); } }); });
}
delay.sort((a, b) => a - b);
console.log(`while the day runs: ${LIVE.map(([a, b], n) => `${a}+${b} ${((100 * caught[n][0]) / caught[n][1]).toFixed(0)}%`).join(", ")}, median delay ${Math.round(delay[delay.length >> 1])} min; days with any alert, running or final: ${((365 * shown) / days).toFixed(1)} per station per year`);
