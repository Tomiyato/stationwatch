// Does the market's own price help? Chosen on July-September 2026, checked on October-December 2026.
// (Older price history has one point every 12 hours, so 2025 cannot be used.)
//
// chance = what the market gave, before the suspicious reading, to a high in this reading's range or above it.
import fs from "node:fs";
import { attack, rng } from "./lab.js";
import { dayScore } from "../src/rule.js";
import { MARKET, chanceBefore } from "../src/market.js";
import { stations } from "./market-days.js";
const LAG = Number(process.argv[2] ?? 1) * 3600; MARKET.lag = LAG; MARKET.reach = LAG + 6 * 3600;
const dir = new URL("data/prices/", import.meta.url), whole = (v, f) => Math.floor((f ? (v * 9) / 5 + 32 : v) + 0.5 + 1e-9);
const chance = (m, v, t) => chanceBefore(m.ranges, v, m.unit === "F", t)?.chance ?? null;
const all = []; let agree = 0, seen = 0; const differ = [], other = {};
for (const s of stations()) for (const [x, d] of s.S.days.entries()) {
  const f = new URL(`${s.icao}-${d.day}.json`, dir); if (!fs.existsSync(f)) continue; const m = JSON.parse(fs.readFileSync(f)); if (!m) continue;
  if (!(m.source ?? "").toLowerCase().includes(s.icao.toLowerCase())) { other[s.icao] = (other[s.icao] ?? 0) + 1; continue; }      // that day the market used another station
  let high = -99; for (let i = d.from; i < d.to; i++) high = Math.max(high, s.S.V[i]);
  const won = m.ranges.find((r) => r.won), v = whole(high, m.unit === "F"); if (won) { seen++; if (v >= won.lo && v <= won.hi) agree++; else differ.push(`${s.icao} ${d.day} ours ${v}, market ${won.lo}..${won.hi}`); }
  all.push({ s, d, x, m, tune: d.day < "2026-10-01" });
}
console.log(`city-days with a market: ${all.length}; our high matches the market's result on ${agree} of ${seen}`); console.log("days settled on another station, left out:", other); console.log("differences:", differ.slice(0, 12).join(" | "));
// Ordinary days whose sensor score is noticeable (every such day was downloaded).
const REACH = 6, nat = [];
for (const c of all) { const r = dayScore(c.s.S, c.s.M, c.d), over = r.top - c.s.M.limit; if (over > -REACH) nat.push({ ...c, over, p: chance(c.m, c.s.S.V[r.at], c.s.S.R[r.at].t), t: c.s.S.R[r.at] }); }
const TESTS = [["spike", 1], ["spike", 2], ["hour", 1], ["hour", 2], ["slow", 1], ["slow", 2]], sim = TESTS.map(([kind, k], n) => {
  const random = rng(8000 + n), out = [];
  for (const c of all) { if (c.x % 3) continue; const a = attack(c.s.S, c.d, kind, k, random); if (!a) continue; const r = dayScore(c.s.S, c.s.M, c.d); out.push({ tune: c.tune, over: r.top - c.s.M.limit, p: r.at === null ? null : chance(c.m, c.s.S.V[r.at], c.s.S.R[r.at].t) }); a.undo(); }
  return out;
});
const days = (tune) => stations_days(tune); function stations_days(tune) { let n = 0; for (const s of new Set(all.map((c) => c.s))) { const first = all.filter((c) => c.s === s).map((c) => c.d.day).sort()[0]; n += s.S.days.filter((d) => d.day >= first && (d.day < "2026-10-01") === tune).length; } return n; }
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : NaN; };
const show = (name, list) => { const p = list.filter((r) => r.p !== null).map((r) => r.p); console.log(name.padEnd(34), `n=${list.length} priced=${p.length}`.padEnd(20), "chance quartiles", [0.25, 0.5, 0.75].map((x) => q(p, x).toFixed(3)).join(" "), "| below 2%:", ((100 * p.filter((v) => v < 0.02).length) / p.length).toFixed(0) + "%", "below 5%:", ((100 * p.filter((v) => v < 0.05).length) / p.length).toFixed(0) + "%"); };
console.log("\nWhat did the market think? (tuning months)"); show("ordinary, sensor alert", nat.filter((r) => r.tune && r.over > 0)); show("ordinary, sensor score close", nat.filter((r) => r.tune && r.over <= 0)); TESTS.forEach(([a, b], n) => show(`simulated ${a}+${b}`, sim[n].filter((r) => r.tune)));
// Use 1: a second label. Of the sensor alerts, how many had a market chance below a limit before the reading?
console.log(`\nprice taken ${LAG / 3600} h before the reading\n\nalerts whose outcome the market thought unlikely ("backed by the market")`);
console.log("".padEnd(22) + ["tuning Jul-Sep", "check Oct-Dec"].map((h) => (h + ": false/yr  " + TESTS.map(([a, b]) => `${a}+${b}`.padStart(8)).join("")).padEnd(80)).join(""));
for (const limit of [1.01, 0.1, 0.05, 0.03, 0.02]) console.log((limit > 1 ? "every sensor alert" : `chance below ${limit * 100}%`).padEnd(22) + [true, false].map((tune) => `${((365 * nat.filter((r) => r.tune === tune && r.over > 0 && (limit > 1 || (r.p !== null && r.p < limit))).length) / days(tune)).toFixed(1)}`.padStart(25) + "  " + sim.map((l) => { const g = l.filter((r) => r.tune === tune); return `${((100 * g.filter((r) => r.over > 0 && (limit > 1 || (r.p !== null && r.p < limit))).length) / g.length).toFixed(0)}%`.padStart(8); }).join("").padEnd(53)).join(""));
console.log("alerts with chance below 5%:", nat.filter((r) => r.over > 0 && r.p !== null && r.p < 0.05).map((r) => `${r.s.icao} ${r.d.day} ${r.p.toFixed(3)}`).join(", "));
// Use 2: mix the price into the score.
// Variants. A price may only add suspicion ("confirm") or also remove it ("both ways"). weight: points per factor of e in the chance.
const bonus = (p, w, two) => (p === null ? 0 : Math.max(two ? -4 : 0, Math.min(5, w * Math.log((two ? 0.2 : 0.1) / p))));
console.log(`\nprice mixed into the score\n${"".padEnd(30)}${["tune", "check"].map((h) => (h + ": " + TESTS.map(([a, b]) => `${a}+${b}`.padStart(8)).join("") + "  false/yr").padEnd(72)).join("")}`);
for (const [name, w, two] of [["sensor only", 0, false], ["confirm, weight 0.5", 0.5, false], ["confirm, weight 1", 1, false], ["confirm, weight 1.5", 1.5, false], ["both ways, weight 0.5", 0.5, true], ["both ways, weight 1", 1, true]]) {
  const sc = (r) => r.over + bonus(r.p, w, two), nTune = days(true), base = nat.filter((r) => r.tune && r.over > 0).length;
  const cut = nat.filter((r) => r.tune).map(sc).sort((a, b) => b - a)[base] ?? 0, line = [];   // same number of false alerts as the sensor rule had while tuning
  for (const tune of [true, false]) line.push("      " + sim.map((l) => { const s = l.filter((r) => r.tune === tune); return `${((100 * s.filter((r) => sc(r) > cut).length) / s.length).toFixed(0)}%`.padStart(8); }).join("") + `${((365 * nat.filter((r) => r.tune === tune && sc(r) > cut).length) / days(tune)).toFixed(1)}`.padStart(10) + "      ");
  console.log(`${name} (cut ${cut.toFixed(1)})`.padEnd(30) + line.join("  "));
}
