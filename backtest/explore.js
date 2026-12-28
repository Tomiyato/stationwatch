// Compare candidate rules on 2025 only: calibrate on odd weeks, score on even weeks.
import { AROUND, CITIES, attack, deciders, has, load, rng, stats, zoneOf } from "./lab.js";
import { fit, surprise } from "./model.js";
import { median } from "../src/detector.js";
const BUDGET = Number(process.argv[2] ?? 4);           // accepted alerts per city per year
const jobs = CITIES.map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]).filter((j) => has(j[2][0]));
jobs.push(["Paris CDG", "LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
const week = (d) => Math.floor(Date.parse(d.day) / 6048e5) % 2;
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const TESTS = [["spike", 1], ["spike", 2], ["spike", 3], ["hour", 1], ["hour", 2], ["hour", 3], ["slow", 2], ["slow", 3]];
const total = {}, alarms = {};
for (const [city, icao, files, zone] of jobs) {
  const S = load(files, icao, zone); 
  const train = S.days.filter((d) => week(d) === 1), test = S.days.filter((d) => week(d) === 0);
  if (train.length < 60) { console.log(city, "too few days", S.days.length); continue; }
  const full = fit(S, train), halves = [0, 1].map((h) => train.filter((d) => Math.floor(Date.parse(d.day) / 12096e5) % 2 === h)), cross = halves.map((_, h) => fit(S, halves[1 - h])); let M = full; if (!M || cross.includes(null)) { console.log(city, "no model"); continue; }
  // Ordinary size of each statistic at this station by time of day (robust spread on training weeks).
  const block = (i) => Math.floor(S.R[i].hour / 4), pool = {};
  for (const d of train) for (let i = d.from; i < d.to; i++) { const s = stats(S, S.V, d, i); if (s) for (const k in s) if (s[k] !== null) ((pool[k] ??= [])[block(i)] ??= []).push(Math.abs(s[k])); }
  const sd = (k, i) => Math.max(0.35, q(pool[k][block(i)] ?? [1], 0.9) / 1.645);
  const RULES = {
    "old (before only)": (s) => s.before,
    around: (s) => s.around, spike: (s) => s.spike,
    "sum of both/sd": (s, i) => s.around === null ? null : s.around / sd("around", i) + (s.spike === null ? 0 : s.spike / sd("spike", i)),
    "model close": (s, i, d) => surprise(S, M, S.V, d, i)?.close,
    "model wide": (s, i, d) => surprise(S, M, S.V, d, i)?.wide,
    "model max": (s, i, d) => { const z = surprise(S, M, S.V, d, i); return z && Math.max(z.close ?? -9, z.wide ?? -9); },
    "model sum": (s, i, d) => { const z = surprise(S, M, S.V, d, i); return z && (z.close ?? z.wide) + z.wide; },
  };
  const best = (f, d) => { let m = -99; for (const i of deciders(S, S.V, d)) { const s = stats(S, S.V, d, i); if (s) m = Math.max(m, f(s, i, d) ?? -99); } return m; };
  for (const [name, f] of Object.entries(RULES)) {
    const base = halves.flatMap((days, h) => { M = cross[h]; return days.map((d) => best(f, d)); }).sort((a, b) => b - a); M = full; const allow = Math.max(1, Math.round((BUDGET * train.length) / 365));
    const limit = name.startsWith("old") ? 3 : Math.max(0.5, base[allow]) + 1e-6;
    (alarms[name] ??= []).push((365 * test.filter((d) => best(f, d) >= limit).length) / test.length);
    TESTS.forEach(([kind, k], n) => {
      const random = rng(1000 + n), cell = ((total[name] ??= {})[kind + k] ??= [0, 0]);
      for (const d of test) { const a = attack(S, d, kind, k, random); if (!a) continue; cell[1]++; cell[0] += best(f, d) >= limit; a.undo(); }
    });
  }
}
console.log(`\n${jobs.length} stations, 2025 even weeks, budget ${BUDGET}/year\n${"rule".padEnd(20)}${TESTS.map(([a, b]) => `${a}+${b}`.padStart(9)).join("")}   alerts/yr median  max`);
for (const n in total) console.log(n.padEnd(20) + TESTS.map(([a, b]) => { const [h, t] = total[n][a + b]; return `${((100 * h) / t).toFixed(0)}%`.padStart(9); }).join("") + `   ${median(alarms[n]).toFixed(1).padStart(8)} ${Math.max(...alarms[n]).toFixed(0).padStart(9)}`);
