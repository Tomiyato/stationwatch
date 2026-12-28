// Once, with the owner's key: node src/setup.js <authority key file>
import fs from "node:fs";
import { connect, signer } from "./rpc.js";
import { setup } from "./record.js";
const config = JSON.parse(fs.readFileSync(new URL("../config.json", import.meta.url))), authority = await signer(process.argv[2]);
if (authority.address !== config.authority) throw new Error(`This is the key of ${authority.address}, but config.json expects ${config.authority}`);
const r = await setup(connect(), authority, process.env.PUBLISHER ?? config.publisher);
console.log(`credential ${r.credential}\nschema ${r.schema}\n${r.done.length ? `sent ${r.done.join(", ")}` : "already set up"}`);
