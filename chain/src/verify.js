// Check one verdict without trusting us: node src/verify.js KORD 2026-12-28
// Takes the record from Solana and the readings from GitHub, compares the fingerprint, then runs the rule again.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { connect } from "./rpc.js";
import { read } from "./record.js";
import { STATUS } from "./schema.js";
import { bucket, dayFormatter } from "../../src/detector.js";
import { RULE, dayScore, hourFormatter, prepare } from "../../src/rule.js";
import { TIMEZONES } from "../../src/timezones.js";
const load = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), config = load("../config.json"), [icao, day] = process.argv.slice(2);
if (!/^[A-Z]{4}$/.test(icao ?? "") || !/^\d{4}-\d\d-\d\d$/.test(day ?? "")) { console.error("Usage: node src/verify.js KORD 2026-12-28"); process.exit(2); }
const say = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${text}`); if (!ok) process.exitCode = 1; };
const r = await read(connect(), process.env.AUTHORITY ?? config.authority, icao, day);
if (r.missing) { console.log(`No record on chain for ${icao} ${day} (${r.address})`); process.exit(1); }
const name = Object.keys(STATUS).find((k) => STATUS[k] === r.status), high = `${r.settles_at} °${String.fromCharCode(r.unit)}`;
console.log(`${icao} ${day}: ${name}${r.final ? "" : " (the day is still running)"}, high ${high}${r.settles_without !== r.settles_at ? `, ${r.settles_without} without the suspicious reading` : ""}\nrecord ${r.address}, signed by ${r.signer}`);
if (!r.final) process.exit();
const file = `data/evidence/${day}-${icao}.json`, text = process.env.EVIDENCE ? fs.readFileSync(`${process.env.EVIDENCE}/${day}-${icao}.json`, "utf8") : await fetch(`https://raw.githubusercontent.com/Tomiyato/stationwatch/data/evidence/${day}-${icao}.json`).then((x) => { if (!x.ok) throw new Error(`No readings found: ${file}`); return x.text(); });
say(createHash("sha256").update(text).digest("hex") === Buffer.from(r.data_hash).toString("hex"), "the readings match the fingerprint on chain");
const rows = JSON.parse(text), city = load("../../src/cities.json").find((c) => c.icao === icao), model = load("../../src/models.json")[icao], zone = TIMEZONES[city.tzKey], fahrenheit = icao[0] === "K";
const S = prepare({ readings: rows.map((x) => [x[0], x[1]]), near: rows[0].slice(2).map((_, j) => rows.filter((x) => x[j + 2] !== null).map((x) => [x[0], x[j + 2]])), localDay: dayFormatter(zone), localHour: hourFormatter(zone), fahrenheit });
const d = S.days.find((x) => x.day === day), top = Math.max(...S.V.slice(d.from, d.to)); say(bucket(top, fahrenheit) === r.settles_at, `the highest reading gives ${bucket(top, fahrenheit)}`);
if (!model || r.rule !== RULE.version) console.log(`     the rule is not run again (${model ? `recorded with ${r.rule}, this code has ${RULE.version}` : "this station has no trained rule"})`);
else { const s = dayScore(S, model, d); say((s.top > model.limit) === (r.status === STATUS.unusual), `the rule gives ${s.top > model.limit ? "unusual" : "nothing unusual"} again${s.top > -99 ? ` (score ${s.top.toFixed(1)}, limit ${model.limit.toFixed(1)})` : ""}`); }
