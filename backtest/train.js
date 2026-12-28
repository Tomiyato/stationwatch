// Write src/models.json: one small model per live station, learned on 2025. Prints the shared threshold as a check.
import fs from "node:fs";
import { AROUND, CITIES, has, load, zoneOf } from "./lab.js";
import { fit } from "./model.js";
import { dayScore } from "../src/rule.js";
const half = (d) => Math.floor(Date.parse(d.day) / 12096e5) % 2, round = (x) => Math.round(x * 1e4) / 1e4;
const tested = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]);
tested.push(["Paris CDG", "LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"], ["Paris", "LFPB", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
const extra = ["Austin", "Seattle", "Buenos Aires"].map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]).filter((j) => has(j[2][0]));
const cut = (list) => list[Math.round((4 * list.length) / 365)], out = {}, pool = [];
for (const [city, icao, files, zone] of [...tested, ...extra]) {
  const S = load(files, icao, zone), cross = [0, 1].map((h) => fit(S, S.days.filter((d) => half(d) !== h))), M = fit(S, S.days);
  if (!M || cross.includes(null)) { console.log("no model for", city, S.days.length, "days"); continue; }
  const natural = S.days.map((d) => dayScore(S, cross[half(d)], d).top).sort((a, b) => b - a);
  const isTested = tested.some((t) => t[1] === icao); if (isTested) pool.push(...natural);
  const full = S.ids.map((s) => (s.length === 3 ? "K" + s : s));
  out[icao] = { city, days: S.days.length, testedOn2026: isTested, own: cut(natural), neighbours: full, views: Object.fromEntries(Object.entries(M).map(([k, v]) => [k, { w: v.w.map(round), sd: v.sd.map(round) }])) };
}
const shared = cut(pool.sort((a, b) => b - a));
for (const m of Object.values(out)) { m.limit = round((m.own + shared) / 2); delete m.own; }
fs.writeFileSync(new URL("../src/models.json", import.meta.url), JSON.stringify(out, null, 1));
console.log("shared threshold", shared.toFixed(3), "|", Object.entries(out).map(([k, m]) => `${k} ${m.limit.toFixed(1)}${m.testedOn2026 ? "" : "*"}`).join(" "));
