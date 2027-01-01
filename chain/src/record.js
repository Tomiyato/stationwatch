// Write verdicts to the Solana Attestation Service. A final verdict is written once and never touched again.
import { deserializeAttestationData, fetchAllMaybeAttestation, fetchMaybeCredential, fetchMaybeSchema, fetchSchema, findEventAuthorityPda, getCloseAttestationInstruction, getCreateAttestationInstruction,
  getCreateCredentialInstruction, getCreateSchemaInstruction, serializeAttestationData } from "@solana/attestation";
import { CREDENTIAL, DESCRIPTION, FIELDS, LAYOUT, PROGRAM, SCHEMA, addresses, fromFinal, fromRunning, nonceOf } from "./schema.js";
import { send } from "./rpc.js";

/** Once, with the owner's key: create the credential, allow the publisher's key to sign for it, and describe the record. */
export async function setup(rpc, authority, publisher) {
  const at = await addresses(authority.address), done = [];
  if (!(await fetchMaybeCredential(rpc, at.credential, { commitment: "confirmed" })).exists)
    done.push(await send(rpc, authority, [getCreateCredentialInstruction({ payer: authority, credential: at.credential, authority, name: CREDENTIAL, signers: [publisher] })]));
  if (!(await fetchMaybeSchema(rpc, at.schema, { commitment: "confirmed" })).exists)
    done.push(await send(rpc, authority, [getCreateSchemaInstruction({ payer: authority, authority, credential: at.credential, schema: at.schema, name: SCHEMA, description: DESCRIPTION, layout: Uint8Array.from(LAYOUT), fieldNames: FIELDS })]));
  return { ...at, done };
}

/** Everything that should be on chain now: finished days, and days still running that already have an unusual reading. */
export function wanted(verdicts, status, now, keepDays = 4) {
  const list = new Map(), oldest = new Date((now - keepDays * 86400) * 1000).toISOString().slice(0, 10);
  for (const c of status?.cities ?? []) for (const d of [c.yesterday, c.today]) if (d?.alarm && !d.final) list.set(`${c.icao} ${d.day}`, { icao: c.icao, day: d.day, data: fromRunning(c, d, d.alarm.instant ? "jump-1" : status.rule.version) });
  for (const v of verdicts) if (v.day >= oldest) list.set(`${v.icao} ${v.day}`, { icao: v.icao, day: v.day, data: fromFinal(v) });
  return [...list.values()];
}

export async function record(rpc, authority, publisher, items) {
  const at = await addresses(authority), schema = (await fetchSchema(rpc, at.schema, { commitment: "confirmed" })).data, [eventAuthority] = await findEventAuthorityPda();
  const spots = await Promise.all(items.map((i) => at.verdict(i.icao, i.day))), out = { written: [], kept: 0, failed: [] }, have = [];
  for (let i = 0; i < spots.length; i += 100) have.push(...(await fetchAllMaybeAttestation(rpc, spots.slice(i, i + 100), { commitment: "confirmed" })));
  for (const [n, item] of items.entries()) {
    const old = have[n].exists ? deserializeAttestationData(schema, have[n].data.data) : null, data = serializeAttestationData(schema, item.data);
    if (old && (old.final || Buffer.compare(Buffer.from(data), Buffer.from(have[n].data.data)) === 0)) { out.kept++; continue; }
    const common = { payer: publisher, authority: publisher, credential: at.credential, attestation: spots[n] };
    // A running alert is replaced by the final verdict in one transaction, so there is no moment without a record.
    const steps = [...(old ? [getCloseAttestationInstruction({ ...common, eventAuthority, attestationProgram: PROGRAM })] : []),
      getCreateAttestationInstruction({ ...common, schema: at.schema, nonce: nonceOf(item.icao, item.day), expiry: 0, data })];
    try { out.written.push({ icao: item.icao, day: item.day, status: item.data.status, final: item.data.final, address: spots[n], signature: await send(rpc, publisher, steps) }); }
    catch (e) { out.failed.push(`${item.icao} ${item.day}: ${e.message}`); }
  }
  return out;
}

/** Which of these are on chain already. Needs no key. */
export async function present(rpc, authority, items) {
  const at = await addresses(authority), spots = await Promise.all(items.map((i) => at.verdict(i.icao, i.day))), have = [];
  for (let i = 0; i < spots.length; i += 100) have.push(...(await fetchAllMaybeAttestation(rpc, spots.slice(i, i + 100), { commitment: "confirmed" })));
  return items.filter((_, n) => have[n].exists);
}

export async function read(rpc, authority, icao, day) {
  const at = await addresses(authority), schema = (await fetchSchema(rpc, at.schema, { commitment: "confirmed" })).data, address = await at.verdict(icao, day);
  const [a] = await fetchAllMaybeAttestation(rpc, [address], { commitment: "confirmed" });
  return a.exists ? { address, signer: a.data.signer, ...deserializeAttestationData(schema, a.data.data) } : { address, missing: true };
}
