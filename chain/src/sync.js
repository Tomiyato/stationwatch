// After every collection: put new verdicts on chain and list the records for the page. Without PUBLISHER_KEY it only lists what is there.
import fs from "node:fs";
import { connect, signer } from "./rpc.js";
import { present, record, wanted } from "./record.js";
import { addresses } from "./schema.js";
const root = new URL("../../", import.meta.url), at = (f) => new URL(f, root), config = JSON.parse(fs.readFileSync(new URL("../config.json", import.meta.url)));
const publisher = process.env.PUBLISHER_KEY ? await signer(process.env.PUBLISHER_KEY) : null, rpc = connect(), authority = process.env.AUTHORITY ?? config.authority;
const verdicts = fs.readFileSync(at("data/verdicts.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)), status = JSON.parse(fs.readFileSync(at("web/data/status.json")));
const models = JSON.parse(fs.readFileSync(at("src/models.json")));        // only stations the rule can judge
const items = wanted(verdicts, status, Math.floor(Date.now() / 1000)).filter((i) => models[i.icao]), r = publisher ? await record(rpc, authority, publisher, items) : null;
const { verdict, credential, schema } = await addresses(authority);
const list = {}; for (const i of await present(rpc, authority, items)) (list[i.icao] ??= {})[i.day] = await verdict(i.icao, i.day);
fs.writeFileSync(at("web/data/chain.json"), JSON.stringify({ network: config.network, credential, schema, records: list }));
if (!r) { console.log(`No publisher key: nothing recorded, ${Object.values(list).reduce((n, d) => n + Object.keys(d).length, 0)} of ${items.length} are on chain already`); process.exit(0); }
const { value: balance } = await rpc.getBalance(publisher.address).send();
console.log(`written ${r.written.length}, already there ${r.kept}, failed ${r.failed.length}, balance ${Number(balance) / 1e9} SOL`); for (const w of r.written) console.log(`  ${w.icao} ${w.day}${w.final ? "" : " (running)"} ${w.address}`);
if (r.failed.length) { console.error(r.failed.slice(0, 5).join("\n")); process.exitCode = 1; }
