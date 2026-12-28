// Test the frozen rule on a year that played no part in anything: node holdout.js h24
// Reads src/rule.js and src/models.json exactly as the live page does. Nothing is learned or adjusted here.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { AROUND, CITIES, attack, deciders, has, load, rng, stats, zoneOf } from "./lab.js";
import { running } from "./model.js";
import { RULE, dayScore } from "../src/rule.js";
import { median } from "../src/detector.js";
const prefix = process.argv[2] ?? "h24", url = (f) => new URL(f, import.meta.url), MODELS = JSON.parse(fs.readFileSync(url("../src/models.json")));
const hash = (f) => createHash("sha256").update(fs.readFileSync(url(f), "utf8").replace(/\r/g, "")).digest("hex").slice(0, 12);
console.log(`rule ${RULE.version}, src/rule.js ${hash("../src/rule.js")}, src/models.json ${hash("../src/models.json")}, data ${prefix}`);
const CITY = Object.fromEntries([...CITIES, "Miami", "Denver", "Austin", "Seattle"].map((c) => [AROUND[c].icao, c])); CITY.LFPB = "Paris"; CITY.LFPG = "Paris CDG";
const GROUPS = { "choosing": (i) => !["KMIA", "KDEN", "KAUS", "KSEA"].includes(i), "never": (i) => ["KMIA", "KDEN", "KAUS", "KSEA"].includes(i) };
const TESTS = ["spike", "hour", "slow"].flatMap((k) => [1, 2, 3, 4].map((n) => [k, n])), out = [];
for (const [icao, M] of Object.entries(MODELS)) {
  const files = prefix === "c" && icao.startsWith("LFP") ? ["2026.csv"] : [`${prefix}_${icao}.csv`]; if (!has(files[0])) { console.log("no data for", icao); continue; }
  const S = load(files, icao, icao.startsWith("LFP") ? "Europe/Paris" : zoneOf(CITY[icao]), M.neighbours.map((k) => (k.length === 4 && k[0] === "K" ? k.slice(1) : k)));
  const days = prefix[0] === "h" ? S.days.filter((d) => d.day.startsWith("20" + prefix.slice(1))) : S.days;
  const RULES = { first: (d) => deciders(S, S.V, d).some((i) => (stats(S, S.V, d, i)?.before ?? -9) >= 3), final: (d) => dayScore(S, M, d).top > M.limit };
  if (!days.length) { console.log(`${icao}: no usable days, too few of its neighbours reported`); continue; }
  const r = { icao, city: CITY[icao], days: days.length, rules: {} };
  for (const [name, fires] of Object.entries(RULES)) {
    const alerts = new Set(days.filter(fires)), hits = TESTS.map(() => [0, 0]);
    TESTS.forEach(([kind, k], n) => { const random = rng(5000 + n); for (const d of days) { if (alerts.has(d)) continue; const a = attack(S, d, kind, k, random); if (a) { hits[n][1]++; hits[n][0] += fires(d); a.undo(); } } });
    r.rules[name] = { alerts: [...alerts].map((d) => d.day), hits };
  }
  const odd = days.map((d) => running(S, M, d).some((x) => x.top > M.runningLimit)); r.shown = days.filter((d, x) => odd[x] || r.rules.final.alerts.includes(d.day)).length;
  r.live = [["spike", 2], ["spike", 3]].map(([kind, k], n) => { const random = rng(6000 + n), c = [0, 0]; days.forEach((d, x) => { if (odd[x] || x % 3) return; const a = attack(S, d, kind, k, random); if (!a) return; c[1]++; c[0] += running(S, M, d, a.i + 1).some((q) => q.top > M.runningLimit); a.undo(); }); return c; });
  r.what = days.filter((d) => r.rules.final.alerts.includes(d.day)).map((d) => { const s = dayScore(S, M, d), x = S.R[s.at]; return `${icao} ${d.day} ${String(x.hour).padStart(2, "0")}h read ${x.v.toFixed(1)}, neighbours ${x.med.toFixed(1)}, score ${s.top.toFixed(1)}/${M.limit.toFixed(1)}`; });
  out.push(r);
}
const pct = (list, name, n) => { const h = list.reduce((a, r) => a + r.rules[name].hits[n][0], 0), t = list.reduce((a, r) => a + r.rules[name].hits[n][1], 0); return (100 * h) / t; };
const table = (title, list) => { if (!list.length) return; console.log(`\n${title}: ${list.length} stations, ${list.reduce((a, r) => a + r.days, 0)} station-days\n      ${TESTS.map(([a, b]) => `${a}+${b}`.padStart(8)).join("")}   alerts/yr median  mean   max`);
  for (const name of ["first", "final"]) { const rate = list.map((r) => (365 * r.rules[name].alerts.length) / r.days); console.log(name.padEnd(6) + TESTS.map((_, n) => `${pct(list, name, n).toFixed(1)}%`.padStart(8)).join("") + `${median(rate).toFixed(1).padStart(12)} ${(rate.reduce((a, b) => a + b) / rate.length).toFixed(1).padStart(9)} ${Math.max(...rate).toFixed(0).padStart(5)}`); }
  const d = list.reduce((a, r) => a + r.days, 0); console.log(`while the day runs: ${["+2", "+3"].map((k, n) => `${k} ${((100 * list.reduce((a, r) => a + r.live[n][0], 0)) / list.reduce((a, r) => a + r.live[n][1], 0)).toFixed(0)}%`).join(", ")}; days with any alert ${((365 * list.reduce((a, r) => a + r.shown, 0)) / d).toFixed(1)} a year`); };
const tested = out.filter((r) => MODELS[r.icao].testedOn2026);
table("the 16 stations of the 2026 test", tested); table("stations used while choosing the rule", out.filter((r) => GROUPS.choosing(r.icao))); table("stations never used while choosing the rule", out.filter((r) => GROUPS.never(r.icao)));
const rates = tested.map((r) => (365 * r.rules.final.alerts.length) / r.days), hit = pct(tested, "final", 1);
console.log(`\ngoal: at least 85% of single readings +2 (${hit.toFixed(1)}%: ${hit >= 85 ? "met" : "MISSED"}), at most 4 alerts per station per year, median (${median(rates).toFixed(1)}: ${median(rates) <= 4 ? "met" : "MISSED"})`);
console.log("\nper station: days, alerts, +2 caught\n" + out.map((r) => `${r.city} ${r.days}d ${r.rules.final.alerts.length} ${((100 * r.rules.final.hits[1][0]) / r.rules.final.hits[1][1]).toFixed(0)}%`).join(" | "));
console.log("\nevery alert:\n" + out.flatMap((r) => r.what).join("\n"));
