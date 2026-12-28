import { lamports } from "@solana/kit";
import { connect } from "../src/rpc.js";
export const url = process.env.LOCAL_RPC ?? "http://127.0.0.1:8899", rpc = connect(url);
const up = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"getHealth"}', signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
export const skip = up ? false : "no local node";
export const fund = async (key) => { await rpc.requestAirdrop(key, lamports(1_000_000_000n)).send(); for (let i = 0; i < 40 && !(await rpc.getBalance(key, { commitment: "confirmed" }).send()).value; i++) await new Promise((r) => setTimeout(r, 300)); };
