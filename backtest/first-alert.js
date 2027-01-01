// When would each known real case have raised its first alert, with the main rule alone and with the instant alert? Routine reports only, as on the live page.
import fs from "node:fs";
import { AROUND, CITIES, load, zoneOf } from "./lab.js";
import { running } from "./model.js";
import { jump } from "../src/jump.js";
const url = (f) => new URL(f, import.meta.url), M = JSON.parse(fs.readFileSync(url("../src/models.json"))), L = JSON.parse(fs.readFileSync(url("../src/jump-limits.json")));
const z = Object.fromEntries(CITIES.map((c) => [AROUND[c].icao, zoneOf(c)])), hm = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const only = { KLGA: 51, KORD: 51 };                      // these stations send the routine report at 51 minutes past the hour
for (const [icao, day, file] of [["LFPG", "2026-04-06", "2026.csv"], ["LFPG", "2026-04-15", "2026.csv"], ["KLGA", "2024-06-30", "h24_KLGA.csv"], ["KORD", "2026-12-06", "c_KORD.csv"]]) {
  const S0 = load([file], icao, z[icao] ?? "Europe/Paris", M[icao].neighbours.map((k) => (k.length === 4 && k[0] === "K" ? k.slice(1) : k))), keep = (t) => !only[icao] || Math.floor(t / 60) % 60 === only[icao];
  const R = S0.R.filter((r) => keep(r.t)), S = { ...S0, R, V: R.map((r) => r.v) }, from = R.findIndex((r) => r.day === day), to = R.findLastIndex((r) => r.day === day) + 1, d = { day, from, to };
  const main = running(S, M[icao], d).find((x) => x.top > M[icao].runningLimit), at = []; for (let i = from; i < to; i++) { const j = jump(S, S0.near, d, i); if (j && j.rise > L[icao]) at.push([hm(R[i].t), R[i].v, j.rise.toFixed(1)]); }
  console.log(icao, day, "instant", JSON.stringify(at), "| main rule with the report of", main && hm(R[main.i].t));
}
