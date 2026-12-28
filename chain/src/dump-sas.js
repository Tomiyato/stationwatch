// Save a copy of the live attestation program for local tests: node src/dump-sas.js sas.so
import fs from "node:fs";
const rpc = async (key) => { const r = await (await fetch("https://api.devnet.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [key, { encoding: "base64" }] }) })).json(); return Buffer.from(r.result.value.data[0], "base64"); };
const { getAddressDecoder } = await import("@solana/kit");
const program = await rpc("22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG"), at = getAddressDecoder().decode(program.subarray(4, 36)), data = (await rpc(at)).subarray(45);
fs.writeFileSync(process.argv[2] ?? "sas.so", data); console.log("program data", at, data.length, "bytes, ELF:", data.subarray(1, 4).toString());
