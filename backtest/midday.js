// 2025 only. The page also judges a day that is still running. On how many ordinary days would an alert appear at some point,
// if the expected high is used (a) never before the day ends, (b) all day, (c) from a given local hour?
import { AROUND, CITIES, attack, load, rng, zoneOf } from "./lab.js";
import { cutoff, fit, fitHigh, limitFor } from "./model.js";
import { RULE, context, deciders, dot, highInputs, surprise } from "../src/rule.js";
const half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2;
const jobs = CITIES.map((c) => [AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]); jobs.push(["LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
function top(S, M, d, weight, settled = true) {
  const all = deciders(S, S.V, d); let m = -99; if (!all.length) return m;
  const q = weight ? highInputs(S, d) : null, e = q && q.mean + dot(M.high.w, q.x);
  for (const i of all) { if (!settled && i === S.R.length - 1) continue; const z = surprise(S, M.v, S.V, d, i, all); if (!z || z.wide === null) continue; const ks = context(S, d, i, all).wide; let u = 0; for (const k of ks) u += S.V[k] - S.R[k].med; if (S.V[i] - S.R[i].med - u / ks.length < RULE.minMove) continue;
    m = Math.max(m, (z.close ?? z.gap ?? z.wide) + z.wide + weight * (q ? Math.max(-3, Math.min(6, (S.V[i] - e) / M.high.sd)) : 0)); }
  return m;
}
const data = jobs.map(([icao, files, zone]) => { const S = load(files, icao, zone), M = [0, 1].map((h) => { const days = S.days.filter((d) => half(d) !== h); return { v: fit(S, days), high: fitHigh(S, days) }; }); return { icao, S, M, plain: S.days.map((d) => top(S, M[half(d)], d, 0)), full: S.days.map((d) => top(S, M[half(d)], d, 2)) }; });
const sharedP = cutoff(data.flatMap((s) => s.plain)), sharedF = cutoff(data.flatMap((s) => s.full));
const BUDGET = Number(process.argv[2] ?? 4), nat = {}, res = {};
// Highest score the page would have shown at any moment of the running day (readings from index `first` on).
function peak(s, M, d, from, first = d.from + 3, stop = d.to) {
  const base = Math.max(0, d.from - 40); let m = -99, seenAt = [];
  for (let e = first; e <= stop; e++) {
    const P = { ...s.S, R: s.S.R.slice(base, e), V: s.S.V.slice(base, e) }, v = top(P, M, { day: d.day, from: d.from - base, to: e - base }, from !== null && s.S.R[e - 1].hour >= from ? 2 : 0, false);
    m = Math.max(m, v); seenAt.push([v, e - 1]);
  }
  return { m, seenAt };
}
const MODES = { "without expected high": null, "expected high all day": 0, "expected high from 15:00": 15 };
const TESTS = [["spike", 2], ["spike", 3], ["hour", 2], ["slow", 2], ["slow", 3]];
console.log(`running-day threshold set for ${BUDGET} days a year\n` + "".padEnd(26) + TESTS.map(([a, b]) => `${a}+${b}`.padStart(8)).join("") + "   median delay   days/yr with any alert (running or final)");
for (const [name, from] of Object.entries(MODES)) {
  for (const s of data) nat[s.icao] = s.S.days.map((d) => peak(s, s.M[half(d)], d, from).m);
  const shared = cutoff(Object.values(nat).flat(), BUDGET), hit = TESTS.map(() => [0, 0]), delays = []; let any = 0, days = 0;
  for (const s of data) {
    const limit = limitFor(cutoff(nat[s.icao], BUDGET), shared), lf = limitFor(cutoff(s.full), sharedF);
    s.S.days.forEach((d, x) => { days++; any += nat[s.icao][x] > limit || s.full[x] > lf; });
    TESTS.forEach(([kind, k], n) => { const random = rng(4000 + n); s.S.days.forEach((d, x) => { if (x % 3 || nat[s.icao][x] > limit) return; const a = attack(s.S, d, kind, k, random); if (!a) return;
      const { seenAt } = peak(s, s.M[half(d)], d, from, a.i + 1), at = seenAt.find(([v]) => v > limit); a.undo(); hit[n][1]++; if (at) { hit[n][0]++; delays.push((s.S.R[at[1]].t - s.S.R[a.i].t) / 60); } }); });
  }
  delays.sort((a, b) => a - b);
  console.log(name.padEnd(26) + hit.map(([h, n]) => `${((100 * h) / n).toFixed(0)}%`.padStart(8)).join("") + `   ${Math.round(delays[delays.length >> 1])} min`.padEnd(18) + ((365 * any) / days).toFixed(1));
}
