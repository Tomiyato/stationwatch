import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../web/data/${f}`, import.meta.url)));
const { tests, stations, alerts } = read("accuracy.json"), days = read("accuracy-days.json");

test("the accuracy page lists every counted verdict, each with its readings", () => {
  for (const s of stations) {
    const mine = alerts.filter((a) => a.icao === s.icao && a.day.startsWith(s.year));
    assert.equal(mine.length, s.alerts); assert.equal(mine.filter((a) => a.real).length, s.real);
    for (const a of mine) assert.ok(days[a.icao][a.day].some(([t, v]) => t === a.alarm.t && v === Math.round(a.alarm.v * 10) / 10), `${a.icao} ${a.day}`);
  }
});
test("the accuracy page shows the figures of the published 2024 run", () => {
  const all = stations.filter((s) => s.year === 2024 && s.inTest), line = fs.readFileSync(new URL("../backtest/results-2024.txt", import.meta.url), "utf8").match(/^final(.*)$/m)[1].trim().split(/\s+/);
  tests.forEach((_, n) => { const [hit, total] = [0, 1].map((k) => all.reduce((a, s) => a + s.caught[n][k], 0)); assert.equal(`${((100 * hit) / total).toFixed(1)}%`, line[n]); });
});
