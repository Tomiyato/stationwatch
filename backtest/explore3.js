// 2025 only: does the day-ahead forecast help? Every day is scored by a model that never saw it.
// All variants get the same number of alerts (4 per station per year, one shared threshold), so the columns compare directly.
import fs from "node:fs";
import { AROUND, CITIES, attack, has, load, rng, zoneOf } from "./lab.js";
import { cutoff, fit, fitHigh, limitFor } from "./model.js";
import { RULE, attachForecast, context, deciders, dot, highInputs, surprise } from "../src/rule.js";
const half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2;
const jobs = CITIES.map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]);
jobs.push(["Paris CDG", "LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
const TESTS = [["spike", 1], ["spike", 2], ["hour", 1], ["hour", 2], ["slow", 1], ["slow", 2], ["slow", 3]];
const near = (z) => z.close ?? z.gap ?? z.wide, F = { forecast: true }, FF = { forecast: true, far: true };
const base = (z) => near(z) + z.wide, H = { high: true }, HF = { high: true, highF: true };
const VARIANTS = {
  "neighbours-3 (now)": [{}, base], "+ forecast hourly": [F, base], "+ far": [{ far: true }, (z) => base(z) + (z.far ?? z.wide)],
  "+ 1 high": [H, (z, h) => base(z) + h], "+ 1 high w/ forecast": [HF, (z, h) => base(z) + h],
  "+ 2 high": [H, (z, h) => base(z) + 2 * h], "+ 2 high w/ forecast": [HF, (z, h) => base(z) + 2 * h],
  "+ 3 high w/ forecast": [HF, (z, h) => base(z) + 3 * h],
  "all, 2 high": [{ ...HF, ...F }, (z, h) => base(z) + 2 * h], "all + far, 2 high": [{ ...HF, ...FF }, (z, h) => base(z) + (z.far ?? z.wide) + 2 * h],
};
const data = jobs.filter(([, i]) => has(`f25_${i}.json`)).map(([city, icao, files, zone]) => ({ city, S: attachForecast(load(files, icao, zone), JSON.parse(fs.readFileSync(new URL(`data/f25_${icao}.json`, import.meta.url)))) }));
console.log(data.length, "stations\n" + "".padEnd(26) + TESTS.map(([a, b]) => `${a}+${b}`.padStart(8)).join("") + "    residual sd (high, if used; else wide view)");
for (const [name, [opt, score]] of Object.entries(VARIANTS)) {
  const hits = TESTS.map(() => [0, 0]), sds = [];
  const top = (S, M, d) => { const all = deciders(S, S.V, d); let m = -99; const q = M.high && highInputs(S, d, M.high.forecast), e = q && q.mean + dot(M.high.w, q.x); for (const i of all) { const z = surprise(S, M, S.V, d, i, all); if (!z || z.wide === null) continue; const ks = context(S, d, i, all).wide; let u = 0; for (const k of ks) u += S.V[k] - S.R[k].med; if (S.V[i] - S.R[i].med - u / ks.length < RULE.minMove) continue; m = Math.max(m, score(z, q ? Math.max(-3, Math.min(6, (S.V[i] - e) / M.high.sd)) : 0)); } return m; };
  for (const s of data) { s.M = [0, 1].map((h) => { const days = s.S.days.filter((d) => half(d) !== h), M = fit(s.S, days, opt); if (opt.high) Object.defineProperty(M, "high", { value: fitHigh(s.S, days, { forecast: opt.highF }) }); return M; }); s.nat = s.S.days.map((d) => top(s.S, s.M[half(d)], d)); sds.push(opt.high ? s.M[0].high.sd : s.M[0].wide.sd[2]); }
  const shared = cutoff(data.flatMap((s) => s.nat));
  for (const s of data) { const limit = limitFor(cutoff(s.nat), shared);
    TESTS.forEach(([kind, k], n) => { const random = rng(2000 + n); for (const d of s.S.days) { const a = attack(s.S, d, kind, k, random); if (a) { hits[n][1]++; hits[n][0] += top(s.S, s.M[half(d)], d) > limit; a.undo(); } } }); }
  console.log(name.padEnd(26) + hits.map(([h, n]) => `${((100 * h) / n).toFixed(1)}%`.padStart(8)).join("") + "    " + (sds.reduce((a, b) => a + b) / sds.length).toFixed(3));
}
