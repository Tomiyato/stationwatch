// Write the data behind the accuracy page: node report.js
// Same rule, days and random seeds as holdout.js, so the totals must equal its output. Every alert is kept with that day's readings.
import fs from "node:fs";
import { AROUND, CITIES, attack, has, load, rng, zoneOf } from "./lab.js";
import { judge } from "../src/collect.js";
import { bucket } from "../src/detector.js";
import { dayScore } from "../src/rule.js";
const url = (f) => new URL(f, import.meta.url), MODELS = JSON.parse(fs.readFileSync(url("../src/models.json"))), r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
const CITY = Object.fromEntries([...CITIES, "Miami", "Denver", "Austin", "Seattle"].map((c) => [AROUND[c].icao, c])); CITY.LFPB = "Paris Le Bourget"; CITY.LFPG = "Paris Charles de Gaulle"; const NAME = { ...CITY, KLGA: "New York" };
// Alerts where the thermometer really was wrong or is reported to have been. Everything else counts as a false verdict.
const REAL = { "LFPG 2026-04-06": "Météo-France filed a complaint about tampering.", "LFPG 2026-04-15": "Météo-France filed a complaint about tampering.", "KORD 2026-12-06": "One faulty report, back to normal an hour later.", "KLGA 2024-06-30": "The report itself gave 25 °C in one place and 38.3 °C in another." };
const TESTS = ["spike", "hour", "slow"].flatMap((k) => [1, 2, 3, 4].map((n) => [k, n])), stations = [], alerts = [], points = {};
for (const [prefix, year] of [["h24", 2024], ["c", 2026]]) for (const [icao, M] of Object.entries(MODELS)) {
  const file = prefix === "c" && icao.startsWith("LFP") ? "2026.csv" : `${prefix}_${icao}.csv`; if (!has(file) || (year === 2026 && !M.testedOn2026)) continue;
  const f = icao[0] === "K", zone = icao.startsWith("LFP") ? "Europe/Paris" : zoneOf(CITY[icao]); if (!zone) throw new Error(`no time zone for ${icao}`);
  const S = load([file], icao, zone, M.neighbours.map((k) => (k.length === 4 && k[0] === "K" ? k.slice(1) : k))), days = year === 2024 ? S.days.filter((d) => d.day.startsWith(year)) : S.days; if (!days.length) continue;
  const fires = (d) => dayScore(S, M, d).top > M.limit, hit = new Set(days.filter(fires)), caught = TESTS.map(() => [0, 0]);
  TESTS.forEach(([kind, k], n) => { const random = rng(5000 + n); for (const d of days) { if (hit.has(d)) continue; const a = attack(S, d, kind, k, random); if (a) { caught[n][1]++; caught[n][0] += fires(d); a.undo(); } } });
  stations.push({ year, icao, city: NAME[icao], days: days.length, alerts: hit.size, real: [...hit].filter((d) => REAL[`${icao} ${d.day}`]).length, caught, inTest: !!M.testedOn2026 });
  for (const d of hit) {
    const v = judge(S, M, d.day, true, 3600), key = `${icao} ${d.day}`;
    alerts.push({ icao, city: NAME[icao], day: d.day, timezone: zone, fahrenheit: f, alarm: v.alarm, high: bucket(v.high.v, f), without: v.alarm.without === null ? null : bucket(v.alarm.without, f), ...(REAL[key] && { real: REAL[key] }) });
    (points[icao] ??= {})[d.day] = S.R.slice(d.from, d.to + 1).map((r) => [r.t, r1(r.v), r1(r.med), r1(r.min), r1(r.max)]);
  }
}
alerts.sort((a, b) => (a.day < b.day ? 1 : -1));
fs.writeFileSync(url("../web/data/accuracy.json"), JSON.stringify({ rule: "neighbours-4", tests: TESTS, stations, alerts }));
fs.writeFileSync(url("../web/data/accuracy-days.json"), JSON.stringify(points));
for (const year of [2024, 2026]) {
  const s = stations.filter((x) => x.year === year && x.inTest), a = alerts.filter((x) => x.day.startsWith(year)), sum = (n) => (100 * s.reduce((t, x) => t + x.caught[n][0], 0)) / s.reduce((t, x) => t + x.caught[n][1], 0);
  console.log(year, `${s.length} stations in the test, ${s.reduce((t, x) => t + x.days, 0)} days`, TESTS.map((_, n) => sum(n).toFixed(1)).join(" "), `| all stations: ${stations.filter((x) => x.year === year).length}, alerts ${a.length}, real ${a.filter((x) => x.real).length}`);
  const by = {}; for (const x of a.filter((x) => !x.real)) { const n = x.without === null ? "?" : x.high - x.without; const k = (x.fahrenheit ? "F" : "C") + n; by[k] = (by[k] ?? 0) + 1; } console.log("  high minus high without the reading:", JSON.stringify(by));
}
