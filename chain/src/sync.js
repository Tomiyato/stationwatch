// After every collection: put new verdicts on chain and list the records for the page. Needs PUBLISHER_KEY; does nothing without it.
import fs from "node:fs";
import { connect, signer } from "./rpc.js";
import { record, wanted } from "./record.js";
import { addresses } from "./schema.js";
const root = new URL("../../", import.meta.url), at = (f) => new URL(f, root), config = JSON.parse(fs.readFileSync(new URL("../config.json", import.meta.url)));
if (!process.env.PUBLISHER_KEY) { console.log("PUBLISHER_KEY is not set, nothing recorded on chain"); process.exit(0); }
const publisher = await signer(process.env.PUBLISHER_KEY), rpc = connect(), authority = process.env.AUTHORITY ?? config.authority;
const verdicts = fs.readFileSync(at("data/verdicts.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)), status = JSON.parse(fs.readFileSync(at("web/data/status.json")));
const models = JSON.parse(fs.readFileSync(at("src/models.json")));        // only stations the rule can judge
const items = wanted(verdicts, status, Math.floor(Date.now() / 1000)).filter((i) => models[i.icao]), r = await record(rpc, authority, publisher, items);
const { verdict, credential, schema } = await addresses(authority), failed = new Set(r.failed.map((f) => f.split(":")[0]));
const list = {}; for (const i of items) if (!failed.has(`${i.icao} ${i.day}`)) (list[i.icao] ??= {})[i.day] = await verdict(i.icao, i.day);
fs.writeFileSync(at("web/data/chain.json"), JSON.stringify({ network: config.network, credential, schema, records: list }));
const { value: balance } = await rpc.getBalance(publisher.address).send();
console.log(`written ${r.written.length}, already there ${r.kept}, failed ${r.failed.length}, balance ${Number(balance) / 1e9} SOL`); for (const w of r.written) console.log(`  ${w.icao} ${w.day}${w.final ? "" : " (running)"} ${w.address}`);
if (r.failed.length) { console.error(r.failed.slice(0, 5).join("\n")); process.exitCode = 1; }
