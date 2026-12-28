// Write the 6 December 2026 example for the page: node chicago.js
import fs from "node:fs";
import { load, zoneOf } from "./lab.js";
import { judge } from "../src/collect.js";
import { bucket } from "../src/detector.js";
const M = JSON.parse(fs.readFileSync(new URL("../src/models.json", import.meta.url))).KORD, day = "2026-12-06", timezone = zoneOf("Chicago");
const S = load(["c_KORD.csv"], "KORD", timezone, M.neighbours.map((k) => (k.length === 4 && k[0] === "K" ? k.slice(1) : k)));
const v = judge(S, M, day, true, 3600), d = S.days.find((x) => x.day === day), r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
const out = { station: "Chicago O’Hare", day, timezone, alarm: { t: v.alarm.t, v: v.alarm.v, med: v.alarm.med, without: v.alarm.without }, high: bucket(v.high.v, true), without: bucket(v.alarm.without, true),
  points: S.R.slice(Math.max(0, d.from - 6), d.to + 1).map((r) => [r.t, r1(r.v), r1(r.med), r1(r.min), r1(r.max)]) };
fs.writeFileSync(new URL("../web/data/chicago.json", import.meta.url), JSON.stringify(out)); console.log(v.status, v.alarm, out.high, out.without, out.points.length);
