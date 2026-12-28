// Create the test-network keys if they do not exist yet. Prints public addresses only.
import fs from "node:fs";
import { createKeyPairSignerFromBytes } from "@solana/kit";
const dir = process.argv[2]; if (!dir) throw new Error("Usage: node src/keys.js <folder outside the repository>");
for (const name of ["authority", "publisher", "program"]) {
  const file = `${dir}/devnet-${name}.json`;
  if (!fs.existsSync(file)) {
    const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    const secret = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).slice(-32), open = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    fs.writeFileSync(file, JSON.stringify([...secret, ...open]), { mode: 0o600 });
  }
  console.log(name, (await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(fs.readFileSync(file))))).address);
}
