// 2025 only. Real weather that every station feels must not raise an alert.
// Compares gates: besides the learned score, the reading must also move away from the plain median of the neighbours by `g` degrees.
import { AROUND, CITIES, attack, has, load, rng, zoneOf } from "./lab.js";
import { fit } from "./model.js";
import { context, deciders, surprise } from "../src/rule.js";
import fs from "node:fs";
const MODELS = JSON.parse(fs.readFileSync(new URL("../src/models.json", import.meta.url)));
const half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2, GATES = [0, 0.5, 1, 1.5, 2];
const jobs = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]);
jobs.push(["Paris CDG", "LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
// Highest gate at which this day still raises an alert, or -1.
function reach(S, M, d, limit) {
  const all = deciders(S, S.V, d); let best = -1;
  for (const i of all) {
    const z = surprise(S, M, S.V, d, i, all); if (!z || z.wide === null || (z.close ?? z.gap ?? z.wide) + z.wide <= limit) continue;
    const ks = context(S, d, i, all).wide, mean = ks.reduce((s, k) => s + S.V[k] - S.R[k].med, 0) / ks.length;
    best = Math.max(best, S.V[i] - S.R[i].med - mean);
  }
  return best;
}
const T = {}, note = (name, r) => { const c = (T[name] ??= { n: 0, hit: GATES.map(() => 0) }); c.n++; GATES.forEach((g, k) => (c.hit[k] += r > (g || -0.5) || (g === 0 && r !== -1))); };
const sums = [];
for (const [city, icao, files, zone] of jobs) {
  const S = load(files, icao, zone), cross = [0, 1].map((h) => fit(S, S.days.filter((d) => half(d) !== h))), limit = MODELS[icao].limit;
  const w = MODELS[icao].views.wide.w; sums.push(`${icao} ${w.reduce((a, b) => a + b, 0).toFixed(2)}`);
  for (const d of S.days) note("ordinary day", reach(S, cross[half(d)], d, limit));
  for (const k of [2, 4, 6, 8]) { const random = rng(300 + k); for (const d of S.days) {
    const spots = []; for (let i = d.from; i < d.to; i++) if (S.R[i].hour >= 12 && S.R[i].hour <= 19 && S.R[i].med !== null) spots.push(i); if (!spots.length) continue;
    const t0 = S.R[spots[Math.floor(random() * spots.length)]].t, ix = []; for (let i = d.from; i < d.to; i++) if (S.R[i].t >= t0 && S.R[i].t < t0 + 7200) ix.push(i);
    const old = ix.map((i) => [i, S.V[i], S.R[i].med, S.R[i].raw]);
    for (const i of ix) { S.V[i] += k; if (S.R[i].med !== null) S.R[i].med += k; S.R[i].raw = S.R[i].raw.map((v) => (v === null ? null : v + k)); }
    note(`everyone +${k} for 2 h`, reach(S, cross[half(d)], d, limit));
    for (const [i, v, m, r] of old) { S.V[i] = v; S.R[i].med = m; S.R[i].raw = r; }
  } }
  for (const [kind, k] of [["spike", 1], ["spike", 2], ["spike", 3], ["hour", 1], ["hour", 2], ["slow", 2], ["slow", 3]]) { const random = rng(900 + k); for (const d of S.days) { const a = attack(S, d, kind, k, random); if (a) { note(`${kind} +${k}`, reach(S, cross[half(d)], d, limit)); a.undo(); } } }
}
console.log("sum of neighbour weights (1 = follows shared weather fully):", sums.join(", "));
console.log("2025".padEnd(24) + GATES.map((g) => (g ? `gate ${g}` : "no gate").padStart(10)).join(""));
for (const [n, c] of Object.entries(T)) console.log(n.padEnd(24) + c.hit.map((h) => (n === "ordinary day" ? ((365 * h) / c.n).toFixed(1) + "/yr" : ((100 * h) / c.n).toFixed(1) + "%").padStart(10)).join(""));
