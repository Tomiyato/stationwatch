// What one on-chain verdict holds, and where to find it. The fixed-size fields come first so a program can read them at fixed offsets.
import { createHash } from "node:crypto";
import { getAddressDecoder } from "@solana/kit";
import { findAttestationPda, findCredentialPda, findSchemaPda } from "@solana/attestation";
import { bucket } from "../../src/detector.js";

export const PROGRAM = "22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG", CREDENTIAL = "StationWatch", SCHEMA = "station-verdict", VERSION = 1;
export const STATUS = { insufficient: 0, normal: 1, unusual: 2 }, NO_PRICE = 65535;
export const DESCRIPTION = "Was the day's high at one weather station set by a reading its neighbours do not support?";
//            offset in the data   0      4         5        6       7             9                  11            19            21           57         ...
export const FIELDS =          ["day", "status", "final", "unit", "settles_at", "settles_without", "reading_at", "market_bps", "data_hash", "station", "rule"];
export const LAYOUT =          [ 2,     0,        10,      0,      6,            6,                 8,            1,            13,          12,        12];   // u32 u8 bool u8 i16 i16 i64 u16 bytes string string

/** The address of a verdict follows from the station and the local day alone, so anybody can find it without asking us. */
export const nonceOf = (icao, day) => getAddressDecoder().decode(createHash("sha256").update(`stationwatch:${icao}:${day}`).digest());
export async function addresses(authority) {
  const [credential] = await findCredentialPda({ authority, name: CREDENTIAL });
  const [schema] = await findSchemaPda({ credential, name: SCHEMA, version: VERSION });
  return { credential, schema, verdict: async (icao, day) => (await findAttestationPda({ credential, schema, nonce: nonceOf(icao, day) }))[0] };
}

const alarmFields = (alarm, high, f) => ({
  settles_at: high, settles_without: alarm && alarm.without !== null ? bucket(alarm.without, f) : high, reading_at: BigInt(alarm?.t ?? 0),
  market_bps: alarm?.market?.chance !== undefined ? Math.min(10000, Math.round(alarm.market.chance * 10000)) : NO_PRICE });

/** From a line of verdicts.jsonl: the day is over and nothing can change any more. */
export const fromFinal = (v) => ({ day: Number(v.day.replaceAll("-", "")), status: STATUS[v.status], final: true, unit: v.unit.charCodeAt(0),
  ...alarmFields(v.alarm, v.settlesAt, v.unit === "F"), data_hash: [...Buffer.from(v.dataHash, "hex")], station: v.icao, rule: v.rule });
/** From status.json: the day still runs and one reading already looks unusual. The evidence is not closed yet, so its hash is zero. */
export const fromRunning = (c, d, rule) => ({ day: Number(d.day.replaceAll("-", "")), status: STATUS.unusual, final: false, unit: c.fahrenheit ? 70 : 67,
  ...alarmFields(d.alarm, bucket(d.high.v, c.fahrenheit), c.fahrenheit), data_hash: Array(32).fill(0), station: c.icao, rule });
