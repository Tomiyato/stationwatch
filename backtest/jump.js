// The instant alert: node jump.js train   learns the limits on 2025 and writes src/jump-limits.json
//                   node jump.js h24|c    runs the finished rule on 2024 or 2026, nothing is adjusted
import fs from "node:fs";
import { createHash } from "node:crypto";
import { AROUND, CITIES, attack, has, load, rng, zoneOf } from "./lab.js";
import { cutoff } from "./model.js";
import { JUMP, jump } from "../src/jump.js";
const url = (f) => new URL(f, import.meta.url), MODELS = JSON.parse(fs.readFileSync(url("../src/models.json"))), mode = process.argv[2] ?? "train", year = { train: 2025, h24: 2024, c: 2026 }[mode];
const CITY = Object.fromEntries([...CITIES, "Miami", "Denver", "Austin", "Seattle"].map((c) => [AROUND[c].icao, c]));
// The page refreshes every 15 to 20 minutes, so the reading may be judged before the last neighbours have reported. Every such moment gets a chance to raise a false alert.
const LOOKS = [0, 300, 600, 900, 1200], KINDS = [["spike", 2], ["spike", 3], ["spike", 4], ["spike", 5], ["spike", 6], ["hour", 4], ["hour", 6]], all = [];
const score = (S, d, i) => { let best = null; for (const w of LOOKS) { const j = jump(S, S.near, d, i, S.R[i].t + w); if (j && (!best || j.rise > best.rise)) best = j; } return best; };
for (const [icao, M] of Object.entries(MODELS)) {
  const fr = icao.startsWith("LFP"), files = year === 2025 ? (fr ? ["2025a.csv", "2025b.csv"] : [`y25_${icao}.csv`]) : year === 2026 && fr ? ["2026.csv"] : [`${mode}_${icao}.csv`]; if (!has(files[0])) { console.log("no data for", icao); continue; }
  const S = load(files, icao, fr ? "Europe/Paris" : zoneOf(CITY[icao]), M.neighbours.map((k) => (k.length === 4 && k[0] === "K" ? k.slice(1) : k))), days = S.days.filter((d) => d.day.startsWith(year)); if (!days.length) { console.log(icao, "no usable days"); continue; }
  const top = days.map((d) => { let best = { rise: -99 }; for (let i = d.from; i < d.to; i++) { const s = score(S, d, i); if (s && s.rise > best.rise) best = { ...s, i, day: d.day }; } return best; });
  const hits = KINDS.map(([kind, k], n) => { const random = rng(8000 + n), out = []; for (const d of days) { const a = attack(S, d, kind, k, random); if (!a) continue; out.push(jump(S, S.near, d, a.i, S.R[a.i].t + 900)?.rise ?? -99); a.undo(); } return out; });
  all.push({ icao, days: days.length, top, hits, S });
}
const total = all.reduce((a, s) => a + s.days, 0), report = (title, limit) => {
  const rate = all.map((s) => (365 * s.top.filter((x) => x.rise > limit(s)).length) / s.days), alerts = all.reduce((a, s) => a + s.top.filter((x) => x.rise > limit(s)).length, 0);
  console.log(`${title}: ${KINDS.map(([a, k], n) => { const h = all.reduce((c, s) => c + s.hits[n].filter((x) => x > limit(s)).length, 0), t = all.reduce((c, s) => c + s.hits[n].length, 0); return `${a}+${k} ${((100 * h) / t).toFixed(1)}%`; }).join("  ")} | days with an instant alert ${alerts} of ${total}, ${((365 * alerts) / total).toFixed(2)} per station per year, worst ${Math.max(...rate).toFixed(1)}`); };
if (mode === "train") {
  const shared = cutoff(all.flatMap((s) => s.top.map((x) => x.rise)), 1), odd = (x, n) => Math.floor(n / 14) % 2, floor = 2.5;
  const half = (s, h) => { const c = cutoff(s.top.filter((x, n) => odd(x, n) !== h).map((x) => x.rise), 1); return Math.max(floor, c > -99 ? (c + shared) / 2 : shared); };
  console.log("shared limit", shared.toFixed(2)); report("one limit for all", () => shared);
  for (const h of [0, 1]) { const rate = all.map((s) => s.top.filter((x, n) => odd(x, n) === h && x.rise > half(s, h)).length); console.log(`limits from half ${1 - h}, alerts in half ${h}: ${rate.reduce((a, b) => a + b)} (${((730 * rate.reduce((a, b) => a + b)) / total).toFixed(2)} a year), worst ${Math.max(...rate) * 2}`); }
  const limits = Object.fromEntries(all.map((s) => { const c = cutoff(s.top.map((x) => x.rise), 1); return [s.icao, Math.round(10 * Math.max(floor, (c + shared) / 2)) / 10]; }));
  report("own limits", (s) => limits[s.icao]); console.log(limits);
  fs.writeFileSync(url("../src/jump-limits.json"), JSON.stringify(limits, null, 1) + "\n");
} else {
  const limits = JSON.parse(fs.readFileSync(url("../src/jump-limits.json"))), hash = (f) => createHash("sha256").update(fs.readFileSync(url(f), "utf8").replace(/\r/g, "")).digest("hex").slice(0, 12);
  console.log(`rule ${JUMP.version}, src/jump.js ${hash("../src/jump.js")}, src/jump-limits.json ${hash("../src/jump-limits.json")}, year ${year}, ${all.length} stations`);
  report("result", (s) => limits[s.icao]);
  for (const s of all) for (const x of s.top) if (x.rise > limits[s.icao]) console.log(`${s.icao} ${x.day} ${new Date(s.S.R[x.i].t * 1000).toISOString().slice(11, 16)}Z read ${s.S.V[x.i].toFixed(1)}, before ${x.before.toFixed(1)}, neighbours ${x.med.toFixed(1)}, rose ${x.rise.toFixed(1)} beyond them, limit ${limits[s.icao]}`);
}
