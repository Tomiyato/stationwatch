// List the city-days whose prices are needed: every day with a noticeable sensor score, plus every third day for simulated changes.
import fs from "node:fs";
import { AROUND, CITIES, load, zoneOf } from "./lab.js";
import { dayScore } from "../src/rule.js";
const MODELS = JSON.parse(fs.readFileSync(new URL("../src/models.json", import.meta.url))), REACH = 6;
export const jobs = [...CITIES, "Miami", "Denver"].map((c) => [c, AROUND[c].icao, zoneOf(c), [`c_${AROUND[c].icao}.csv`]]);
jobs.push(["Paris", "LFPB", "Europe/Paris", ["2026.csv"]]);
export function stations() {
  return jobs.map(([city, icao, zone, files]) => { const M = MODELS[icao]; return { city, icao, M, S: load(files, icao, zone, M.neighbours.map((k) => (k[0] === "K" && k.length === 4 ? k.slice(1) : k))) }; });
}
if (process.argv[1].endsWith("market-days.js")) {
  const out = []; let near = 0;
  for (const { city, icao, M, S } of stations()) S.days.forEach((d, x) => {
    if (d.day < "2026-07-01") return;
    const { top } = dayScore(S, M, d), hot = top > M.limit - REACH; near += hot;
    let high = -99; for (let i = d.from; i < d.to; i++) high = Math.max(high, S.V[i]);
    if (hot || x % 3 === 0) out.push({ city, icao, day: d.day, high, fahrenheit: S.fahrenheit, from: S.R[d.from].t, to: S.R[d.to].t });
  });
  fs.writeFileSync(new URL("data/market-days.json", import.meta.url), JSON.stringify(out));
  console.log(out.length, "city-days, of them with a noticeable score:", near);
}
