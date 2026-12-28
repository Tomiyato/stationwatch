// Write src/models.json: one small model per live station, learned on 2025. Prints the shared threshold as a check.
import fs from "node:fs";
import { AROUND, CITIES, has, load, zoneOf } from "./lab.js";
import { setLimits, study } from "./model.js";
const round = (x) => Math.round(x * 1e4) / 1e4;
const tested = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]);
tested.push(["Paris CDG", "LFPG", ["2025a.csv", "2025b.csv"], "Europe/Paris"], ["Paris", "LFPB", ["2025a.csv", "2025b.csv"], "Europe/Paris"]);
const extra = ["Austin", "Seattle", "Buenos Aires"].map((c) => [c, AROUND[c].icao, [`y25_${AROUND[c].icao}.csv`], zoneOf(c)]).filter((j) => has(j[2][0]));
const out = {}, all = [];
for (const [city, icao, files, zone] of [...tested, ...extra]) {
  const S = load(files, icao, zone), s = study(S);
  if (!s) { console.log("no model for", city, S.days.length, "days"); continue; }
  all.push({ ...s, icao, city, days: S.days.length, tested: tested.some((t) => t[1] === icao), neighbours: S.ids.map((k) => (k.length === 3 ? "K" + k : k)) });
}
const shared = setLimits(all, all.filter((s) => s.tested));
for (const s of all) {
  const { views, high, limit, runningLimit } = s.model;
  out[s.icao] = { city: s.city, days: s.days, testedOn2026: s.tested, neighbours: s.neighbours, limit: round(limit), runningLimit: round(runningLimit), high: { w: high.w.map(round), sd: round(high.sd) }, views: Object.fromEntries(Object.entries(views).map(([k, v]) => [k, { w: v.w.map(round), sd: v.sd.map(round) }])) };
}
fs.writeFileSync(new URL("../src/models.json", import.meta.url), JSON.stringify(out, null, 1));
console.log("shared thresholds", shared, "|", Object.entries(out).map(([k, m]) => `${k} ${m.limit.toFixed(1)}/${m.runningLimit.toFixed(1)}${m.testedOn2026 ? "" : "*"}`).join(" "));
