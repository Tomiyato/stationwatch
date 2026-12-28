// 2025 only. Learn how to weigh the views on odd weeks, score even weeks.
import { AROUND, CITIES, attack, deciders, has, load, rng, stats, zoneOf } from "./lab.js";
import { dot, fit, logistic, surprise } from "./model.js";
import { median } from "../src/detector.js";
const BUDGET = Number(process.argv[2] ?? 4), week = (d) => Math.floor(Date.parse(d.day) / 6048e5) % 2, half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2;
const jobs = CITIES.map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]); jobs.push(["Paris CDG", "LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
const KINDS = ["spike", "hour", "slow"], TESTS = KINDS.flatMap((k) => [1, 2, 3].map((n) => [k, n]));

/** Features of the most surprising deciding readings of a day: one row per reading, grouped by lone or clustered. */
export function rows(S, M, d) {
  const all = deciders(S, S.V, d), out = [];
  // Did the neighbours reach their own high at the same time? If not, a new high here is less believable.
  let restMed = -99; const R = S.R; for (let k = d.from; k < d.to; k++) if (R[k].med !== null && !all.some((i) => Math.abs(R[k].t - R[i].t) <= 5400)) restMed = Math.max(restMed, R[k].med);
  let restOwn = -99; for (let k = d.from; k < d.to; k++) if (!all.some((i) => Math.abs(R[k].t - R[i].t) <= 5400)) restOwn = Math.max(restOwn, S.V[k]);
  for (const i of all) {
    const z = surprise(S, M, S.V, d, i, all); if (!z || z.wide === null) continue;
    const near = z.close ?? z.gap ?? z.wide;
    out.push({ kind: z.close !== null ? 0 : 1, x: [1, near, z.wide, Math.min(near, z.wide), Math.max(near, z.wide), restMed > -99 ? Math.max(-3, Math.min(8, S.V[i] - restOwn - (R[i].med - restMed))) : 0] });
  }
  return out;
}
const data = [];
for (const [city, icao, files, zone] of jobs) {
  const S = load(files, icao, zone), train = S.days.filter((d) => week(d) === 1), test = S.days.filter((d) => week(d) === 0);
  const cross = [0, 1].map((h) => fit(S, train.filter((d) => half(d) !== h))), full = fit(S, train);
  if (!full || cross.includes(null)) { console.log("skipped", city, S.days.length); continue; }
  const natural = train.map((d) => rows(S, cross[half(d)], d)), attacks = [];
  TESTS.forEach(([kind, k], n) => { const random = rng(77 + n); for (const d of train) { const a = attack(S, d, kind, k, random); if (a) { attacks.push(rows(S, cross[half(d)], d)); a.undo(); } } });
  data.push({ city, S, full, train, test, natural, attacks });
}
// One pair of weightings for all stations (lone reading, clustered readings).
const W = [0, 1].map((g) => { const X = [], y = [], w = []; for (const s of data) { for (const r of s.natural.flat()) if (r.kind === g) { X.push(r.x); y.push(0); w.push(1); } for (const r of s.attacks.flat()) if (r.kind === g) { X.push(r.x); y.push(1); w.push(1 / TESTS.length); } } return logistic(X, y, w); });
console.log("weights lone", W[0].map((x) => x.toFixed(2)).join(" "), "| cluster", W[1].map((x) => x.toFixed(2)).join(" "));
const NAMES = { old: null, "near+wide": (r) => r.x[1] + r.x[2], weighed: (r) => dot(W[r.kind], r.x) };
console.log("rule".padEnd(22) + TESTS.map(([a, b]) => `${a}+${b}`.padStart(9)).join("") + "   alerts/yr median  mean  max");
for (const [name, f] of Object.entries(NAMES)) for (const how of name === "old" ? ["fixed"] : ["own", "mixed"]) {
  const top = (rs) => rs.reduce((m, r) => Math.max(m, f(r)), -99);
  const pooled = f && data.flatMap((s) => s.natural.map(top)).sort((a, b) => b - a), n = f && pooled.length, shared = f && pooled[Math.round((BUDGET * n) / 365)];
  const hits = {}, rate = [], per = [];
  for (const s of data) {
    let fires;
    if (!f) fires = (d) => deciders(s.S, s.S.V, d).some((i) => (stats(s.S, s.S.V, d, i)?.before ?? -9) >= 3);
    else { const own = s.natural.map(top).sort((a, b) => b - a)[Math.round((BUDGET * s.natural.length) / 365)], limit = how === "own" ? own : how === "shared" ? shared : (own + shared) / 2; fires = (d) => top(rows(s.S, s.full, d)) > limit; }
    const before = { ...(hits["spike2"] ?? [0, 0]) };
    rate.push((365 * s.test.filter(fires).length) / s.test.length);
    TESTS.forEach(([kind, k], n) => { const random = rng(1000 + n), c = (hits[kind + k] ??= [0, 0]); for (const d of s.test) { const a = attack(s.S, d, kind, k, random); if (a) { c[1]++; c[0] += fires(d); a.undo(); } } });
    const c = hits.spike2; per.push(`${s.city} ${Math.round((100 * (c[0] - before[0])) / (c[1] - before[1]))}%/${rate.at(-1).toFixed(0)}`);
  }
  if (how !== "mixed") console.log("   +2 spike by city:", per.join(", "));
  console.log(`${name} (${how})`.padEnd(22) + TESTS.map(([a, b]) => `${((100 * hits[a + b][0]) / hits[a + b][1]).toFixed(0)}%`.padStart(9)).join("") + `${median(rate).toFixed(1).padStart(14)} ${(rate.reduce((a, b) => a + b) / rate.length).toFixed(1).padStart(7)} ${Math.max(...rate).toFixed(0).padStart(4)}`);
}
