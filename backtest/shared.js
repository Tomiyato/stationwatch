// 2025 only. Real weather that every station feels must not raise an alert. Every day is judged by a model that never saw it.
import { AROUND, CITIES, load, rng, zoneOf } from "./lab.js";
import { setLimits, study } from "./model.js";
import { dayScore } from "../src/rule.js";
const jobs = [...CITIES, "Miami", "Denver"].map((c) => [AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]);
jobs.push(["LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
const all = jobs.map(([icao, files, zone]) => { const S = load(files, icao, zone); return { icao, S, ...study(S) }; });
setLimits(all);
for (const k of [0, 2, 4, 6, 8]) {
  const random = rng(300 + k); let n = 0, hit = 0;
  for (const s of all) for (const d of s.S.days) {
    const { S } = s, spots = []; for (let i = d.from; i < d.to; i++) if (S.R[i].hour >= 12 && S.R[i].hour <= 19 && S.R[i].med !== null) spots.push(i); if (!spots.length) continue;
    const t0 = S.R[spots[Math.floor(random() * spots.length)]].t, saved = [];
    for (let i = d.from; i < d.to; i++) if (S.R[i].t >= t0 && S.R[i].t < t0 + 7200) { saved.push([i, S.V[i], S.R[i].med, S.R[i].raw]); S.V[i] += k; if (S.R[i].med !== null) S.R[i].med += k; S.R[i].raw = S.R[i].raw.map((v) => (v === null ? null : v + k)); }
    n++; hit += dayScore(S, s.crossFor(d), d).top > s.model.limit;
    for (const [i, v, m, r] of saved) { S.V[i] = v; S.R[i].med = m; S.R[i].raw = r; }
  }
  console.log(`every station ${k} degrees warmer for 2 hours: ${((100 * hit) / n).toFixed(1)}% of days flagged`);
}
