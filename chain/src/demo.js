// Replay 6 December 2026 in Chicago through the example market: node src/demo.js <key file with a little test SOL>
// The verdict goes to a separate replay registry made for this run, never to the real StationWatch registry.
import fs from "node:fs";
import { AccountRole, generateKeyPairSigner } from "@solana/kit";
import { connect, send, signer } from "./rpc.js";
import { read, record, setup } from "./record.js";
import { fromFinal } from "./schema.js";
import { marketAddress, open, readMarket, settle } from "./market.js";

const load = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), config = load("../config.json"), day = load("../../web/data/chicago.json");
const rpc = connect(), local = (process.env.SOLANA_RPC ?? "").includes("127.0.0.1"), program = process.env.PAYOUT_PROGRAM ?? config.payoutProgram, STAKE = 2_000_000n;
const link = (a) => (local ? a : `https://explorer.solana.com/address/${a}?cluster=${config.network}`), pause = () => new Promise((r) => setTimeout(r, Number(process.env.PAUSE ?? 0)));
const transfer = (from, to, amount) => { const d = Buffer.alloc(12); d.writeUInt32LE(2); d.writeBigUInt64LE(amount, 4); return { programAddress: "11111111111111111111111111111111", data: d, accounts: [{ address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from }, { address: to, role: AccountRole.WRITABLE }] }; };

const payer = await signer(process.argv[2]), [registry, yes, no] = await Promise.all([1, 2, 3].map(() => generateKeyPairSigner()));
console.log(`\nChicago O'Hare, ${day.day}. High with the faulty report: ${day.high} °F. Without it: ${day.without} °F.\n`);
await send(rpc, payer, [transfer(payer, registry.address, 20_000_000n)]);
const at = await setup(rpc, registry, registry.address), thresholds = [50, 62, 70], markets = [];
console.log("Three markets, each with money inside:");
for (const [i, threshold] of thresholds.entries()) {
  const id = BigInt(Date.now()) * 10n + BigInt(i), address = await marketAddress(program, payer.address, id); markets.push(address);
  await send(rpc, payer, [await open(program, payer, { id, icao: "KORD", day: day.day, threshold, stake: STAKE, deadline: Math.floor(Date.now() / 1000) + 604800, credential: at.credential, schema: at.schema, over: yes.address, under: no.address, arbiter: payer.address })]);
  console.log(`  Will Chicago reach ${threshold} °F?  ${link(address)}`); await pause();
}
const verdict = { icao: "KORD", day: day.day, status: "unusual", settlesAt: day.high, unit: "F", alarm: day.alarm, dataHash: "00".repeat(32), rule: "neighbours-4" };
const r = await record(rpc, registry.address, registry, [{ icao: "KORD", day: day.day, data: fromFinal(verdict) }]); if (r.failed.length) throw new Error(r.failed[0]);
const v = await read(rpc, registry.address, "KORD", day.day);
console.log(`\nStationWatch records its verdict: unusual, ${v.settles_at} °F with the report, ${v.settles_without} °F without it\n  ${link(v.address)}\n`); await pause();
console.log("Anybody can now settle the markets:");
for (const [i, m] of markets.entries()) {
  await send(rpc, payer, [settle(program, m, v.address, yes.address, no.address)]);
  const s = await readMarket(rpc, m); console.log(`  ${thresholds[i]} °F: ${s.state === "held" ? "HELD, the faulty report decides the answer" : `paid at once to "${s.outcome === "over" ? "yes" : "no"}"`}`); await pause();
}
