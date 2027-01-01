// 2025 only. Which measure of a sudden jump tells a raised reading from ordinary weather, using nothing that was reported later?
import fs from "node:fs";
import { AROUND, CITIES, attack, has, load, rng, zoneOf } from "./lab.js";
import { bucket, median } from "../src/detector.js";
const M = JSON.parse(fs.readFileSync(new URL("../src/models.json", import.meta.url)));
const CITY = Object.fromEntries([...CITIES, "Miami", "Denver", "Austin", "Seattle"].map((c) => [AROUND[c].icao, c]));
const looks = [0, 300, 600, 900, 1200];
function measures(S, d, i) {                     // best case over the moments a neighbour may still be missing
  const { R, V, near } = S, t = R[i].t, v = V[i]; if (i - d.from < 3) return null;
  let top = -99; for (let k = d.from; k < i; k++) top = Math.max(top, V[k]);
  if (bucket(v, S.fahrenheit) <= bucket(top, S.fahrenheit)) return null;
  const past = []; for (let k = i - 1; k >= 0 && t - R[k].t <= 10800; k--) past.push(k);
  if (past.length < 2 || t - R[past[0]].t > 4500) return null;
  const at = (j, limit) => { const n = near[j]; let lo = 0, hi = n.length; while (lo < hi) { const m = (lo + hi) >> 1; if (n[m][0] < t - 1200) lo = m + 1; else hi = m; } let b = null; for (let x = lo; x < n.length && n[x][0] <= limit; x++) if (!b || Math.abs(n[x][0] - t) <= Math.abs(b[0] - t)) b = n[x]; return b && b[1]; };
  const ownPrev = v - V[past[0]], own3 = v - past.reduce((a, k) => a + V[k], 0) / past.length, out = [];
  for (const L of looks) {
    const c1 = [], c3 = [];
    for (let j = 0; j < near.length; j++) {
      const now = at(j, t + L); if (now === null) continue;
      const a = R[past[0]].raw[j]; if (a !== null) c1.push(now - a);
      let s = 0, c = 0; for (const k of past) if (R[k].raw[j] !== null) { s += R[k].raw[j]; c++; } if (c * 2 >= past.length) c3.push(now - s / c);
    }
    if (c1.length < 4 || c3.length < 4) continue;
    const q = (x) => x.sort((a, b) => a - b), m1 = ownPrev - median(c1), m3 = own3 - median(c3), x1 = ownPrev - Math.max(...c1), x3 = own3 - Math.max(...c3); q(c1);
    out.push({ prev: m1, mean3: m3, both: Math.min(m1, m3), maxPrev: x1, max3: x3, maxBoth: Math.min(x1, x3), mixed: Math.min(m1, m3) + Math.min(x1, x3), own: Math.min(ownPrev, own3) });
  }
  if (!out.length) return null; const r = {}; for (const k of Object.keys(out[0])) r[k] = Math.max(...out.map((o) => o[k])); r.last = out.at(-1); return r;
}
const names = ["own", "prev", "mean3", "both", "maxPrev", "max3", "maxBoth", "mixed"], st = [];
for (const icao of Object.keys(M)) {
  const fr = icao.startsWith("LFP"), f = fr ? ["2025a.csv", "2025b.csv"] : [`y25_${icao}.csv`]; if (!has(f[0])) continue;
  const S = load(f, icao, fr ? "Europe/Paris" : zoneOf(CITY[icao]), M[icao].neighbours.map((k) => (k.length === 4 && k[0] === "K" ? k.slice(1) : k)));
  const ord = S.days.map((d) => { const b = Object.fromEntries(names.map((n) => [n, -99])); for (let i = d.from; i < d.to; i++) { const m = measures(S, d, i); if (m) for (const n of names) b[n] = Math.max(b[n], m[n]); } return b; });
  const hits = [2, 3, 4, 5, 6].map((k, n) => { const random = rng(7000 + n), o = []; for (const d of S.days) { const a = attack(S, d, "spike", k, random); if (!a) continue; const m = measures(S, d, a.i); a.undo(); o.push(m ? m.last ?? m : null); } return o; });
  st.push({ icao, days: S.days.length, ord, hits });
}
const days = st.reduce((a, s) => a + s.days, 0); console.log(st.length, "stations", days, "days");
for (const per of [0.5, 1, 2]) for (const n of names) {
  const all = st.flatMap((s) => s.ord.map((o) => o[n])).sort((a, b) => b - a), cut = all[Math.round((per * days) / 365)];
  console.log(`${per}/yr ${n.padEnd(8)} limit ${cut.toFixed(1).padStart(5)} caught ${[0, 1, 2, 3, 4].map((h) => { const l = st.flatMap((s) => s.hits[h]); return `+${h + 2}: ${((100 * l.filter((m) => m && m[n] > cut).length) / l.length).toFixed(0)}%`; }).join(" ")} worst station ${Math.max(...st.map((s) => (365 * s.ord.filter((o) => o[n] > cut).length) / s.days)).toFixed(1)}/yr`);
}
console.log("no judgement possible:", [0].map((h) => { const l = st.flatMap((s) => s.hits[h]); return (100 * l.filter((m) => !m).length / l.length).toFixed(1) + "%"; })[0]);
for (const s of st) console.log(s.icao, names.slice(3).map((n) => { const a = s.ord.map((o) => o[n]).sort((x, y) => y - x); return `${n} ${a.slice(0, 4).map((x) => x.toFixed(1)).join("/")}`; }).join("  "));
