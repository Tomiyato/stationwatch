// Build web/data/paris.json (the two reported days) from the archived observations used in the tests.
import fs from "node:fs";
import { analyse, dayFormatter } from "../src/detector.js";
const d = JSON.parse(fs.readFileSync(new URL("../test/fixtures/paris-april-2026.json", import.meta.url)));
const { points, alarms } = analyse({ readings: d.LFPG, neighbours: Object.keys(d).filter((k) => k !== "LFPG").map((k) => d[k]), localDay: dayFormatter("Europe/Paris") });
const days = ["2026-04-06", "2026-04-15"].map((day) => {
  const a = alarms.filter((x) => x.day === day).sort((x, y) => y.v - x.v)[0];
  return { day, alarm: { t: a.t, v: a.v, med: a.med, without: a.without }, points: points.filter((p) => p.day === day && p.med !== null).map((p) => [p.t, p.v, p.med, p.min, p.max]) };
});
fs.mkdirSync(new URL("../web/data/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("../web/data/paris.json", import.meta.url), JSON.stringify({ timezone: "Europe/Paris", days }));
console.log(days.map((x) => [x.day, x.points.length, JSON.stringify(x.alarm)]));
