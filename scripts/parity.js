// Does this JavaScript rule give exactly the alarms of the Python backtest? Needs backtest/data (see backtest/README.md).
import fs from "node:fs";
import { analyse, dayFormatter } from "../src/detector.js";
import { TIMEZONES } from "../src/timezones.js";
const dir = new URL("../backtest/data/", import.meta.url);
const expected = JSON.parse(fs.readFileSync(new URL("results.json", dir)));
const around = JSON.parse(fs.readFileSync(new URL("neighbours.json", dir)));
let bad = 0;
for (const [city, want] of Object.entries(expected)) {
  if (!want.days) continue;
  const icao = city.startsWith("Paris") ? city.slice(6) : around[city].icao;
  const file = city.startsWith("Paris") ? "2026.csv" : `c_${icao}.csv`;
  const series = new Map();
  for (const line of fs.readFileSync(new URL(file, dir), "utf8").split(/\r?\n/).slice(1)) {
    const [s, when, temp] = line.split(",");
    if (!temp) continue;
    if (!series.has(s)) series.set(s, new Map());
    series.get(s).set(Date.parse(when.replace(" ", "T") + ":00Z") / 1000, Number(temp));
  }
  const sorted = (m) => [...m].sort((a, b) => a[0] - b[0]);
  const own = icao[0] === "K" ? icao.slice(1) : icao;
  const readings = sorted(series.get(own)); series.delete(own);
  const { alarms } = analyse({ readings, neighbours: [...series.values()].filter((m) => m.size > 1000).map(sorted),
    localDay: dayFormatter(TIMEZONES[city.startsWith("Paris") ? "Paris" : city]), fahrenheit: icao[0] === "K" });
  const got = [...new Set(alarms.map((a) => a.day))].sort().join(), exp = Object.keys(want.alarms).sort().join();
  if (got !== exp) bad++;
  console.log(got === exp ? "same" : "DIFFERENT", city, Object.keys(want.alarms).length, got === exp ? "" : `\n  js ${got}\n  py ${exp}`);
}
console.log(bad ? `${bad} cities differ` : "all cities identical");
process.exitCode = bad ? 1 : 0;
