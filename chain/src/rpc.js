// The few calls we need, over plain HTTP so they also work in a scheduled job.
import { appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createSolanaRpc, createTransactionMessage, getBase64EncodedWireTransaction,
  getSignatureFromTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners } from "@solana/kit";
import fs from "node:fs";

export const DEVNET = "https://api.devnet.solana.com";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A key is a JSON list of 64 numbers, either in a file or directly in an environment variable. */
export const signer = (source) => createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(source.trim().startsWith("[") ? source : fs.readFileSync(source, "utf8"))));
export const connect = (url = process.env.SOLANA_RPC ?? DEVNET) => createSolanaRpc(url);

/** Send one transaction and wait until the network has confirmed it. */
export async function send(rpc, payer, instructions) {
  const { value: hash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(hash, m), (m) => appendTransactionMessageInstructions(instructions, m)));
  const signature = getSignatureFromTransaction(tx), wire = getBase64EncodedWireTransaction(tx);
  for (let n = 0; ; n++) {
    if (n % 8 === 0) await rpc.sendTransaction(wire, { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 0n }).send();
    await sleep(500);
    const { value: [s] } = await rpc.getSignatureStatuses([signature]).send();
    if (s?.err) throw new Error(`Transaction ${signature} failed: ${JSON.stringify(s.err, (_, v) => (typeof v === "bigint" ? Number(v) : v))}`);
    if (s && s.confirmationStatus !== "processed") return signature;
    if (n > 20 && (await rpc.getBlockHeight({ commitment: "confirmed" }).send()) > hash.lastValidBlockHeight) throw new Error(`Transaction ${signature} expired without being confirmed`);
  }
}
