// Files other programs can read: api/v1/latest.json, api/v1/verdicts.json and a news feed of alerts. Runs after collect.js.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { bucket } from "./detector.js";

const SITE = "https://tomiyato.github.io/stationwatch/", DAYS = 30;
const iso = (t) => new Date(t * 1000).toISOString().replace(".000Z", "Z"), unitOf = (f) => (f ? "F" : "C");
const show = (c, f) => `${(f ? (c * 9) / 5 + 32 : c).toFixed(1).replace(/\.0$/, "")} °${unitOf(f)}`;

/** One reading that looks wrong, in the units the market uses. */
const alarm = (a, f) => a && { at: iso(a.t), read: bucket(a.v, f), neighbours: bucket(a.med, f), highWithout: a.without === null ? null : bucket(a.without, f), marketChanceBefore: a.market?.chance ?? null, instant: a.instant === true };
const day = (icao, d, f, chain) => d && { day: d.day, status: d.status, final: d.final, high: bucket(d.high.v, f), alert: alarm(d.alarm, f), record: chain?.records?.[icao]?.[d.day] ?? null };

export const latest = (status, chain) => ({ updated: iso(status.updated), rule: status.rule.version, network: chain?.network ?? null,
  stations: status.cities.map((c) => ({ icao: c.icao, city: c.city, unit: unitOf(c.fahrenheit), today: day(c.icao, c.today, c.fahrenheit, chain), yesterday: day(c.icao, c.yesterday, c.fahrenheit, chain) })) });

export function history(verdicts, status, chain) {
  const from = iso(status.updated - DAYS * 86400).slice(0, 10);
  return { updated: iso(status.updated), verdicts: verdicts.filter((v) => v.day >= from).map((v) => ({ icao: v.icao, city: v.city, day: v.day, status: v.status, final: true, unit: v.unit, high: v.settlesAt,
    alert: alarm(v.alarm, v.unit === "F"), rule: v.rule, dataHash: v.dataHash, record: chain?.records?.[v.icao]?.[v.day] ?? null })) };
}

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** An entry appears with the first alert and is updated once the day is final. Its id stays the same, so readers do not show it twice. */
export function feed(verdicts, status) {
  const items = new Map(), from = iso(status.updated - DAYS * 86400).slice(0, 10);
  for (const c of status.cities) for (const d of [c.yesterday, c.today]) if (d?.alarm && !d.final) items.set(`${c.icao}/${d.day}`, { city: c.city, icao: c.icao, day: d.day, a: d.alarm, f: c.fahrenheit, final: false, t: d.alarm.t });
  for (const v of verdicts) if (v.alarm && v.day >= from) items.set(`${v.icao}/${v.day}`, { city: v.city, icao: v.icao, day: v.day, a: v.alarm, f: v.unit === "F", final: true, t: v.recordedAt });
  const entries = [...items].sort((a, b) => b[1].t - a[1].t).map(([id, i]) => `  <entry>
    <id>${SITE}#${id}</id>
    <title>${xml(`${i.city} (${i.icao}): ${show(i.a.v, i.f)} looks wrong`)}</title>
    <link href="${SITE}"/>
    <updated>${iso(i.t)}</updated>
    <summary>${xml(`${i.day}. The station read ${show(i.a.v, i.f)} at ${iso(i.a.t).slice(11, 16)} UTC while its neighbours read about ${show(i.a.med, i.f)}.${i.a.without === null ? "" : ` Without that reading the day's high is ${show(i.a.without, i.f)}.`}${i.a.market?.unlikely ? " The market thought such a high unlikely." : ""} ${i.final ? "The day is over, this verdict is final." : i.a.instant ? "This alert came with the newest reading. The next one will confirm or withdraw it." : "The day is still running, this can change."}`)}</summary>
  </entry>`);
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${SITE}</id>
  <title>StationWatch alerts</title>
  <link href="${SITE}"/>
  <link rel="self" href="${SITE}alerts.xml"/>
  <updated>${iso(status.updated)}</updated>
  <author><name>StationWatch</name></author>
${entries.join("\n")}${entries.length ? "\n" : ""}</feed>
`;
}

export function publish() {
  const root = new URL("../", import.meta.url), at = (f) => new URL(f, root), json = (f) => (fs.existsSync(at(f)) ? JSON.parse(fs.readFileSync(at(f))) : null);
  const status = json("web/data/status.json"), chain = json("web/data/chain.json"), file = at("data/verdicts.jsonl");
  const verdicts = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  fs.mkdirSync(at("web/api/v1/"), { recursive: true });
  fs.writeFileSync(at("web/api/v1/latest.json"), JSON.stringify(latest(status, chain)));
  fs.writeFileSync(at("web/api/v1/verdicts.json"), JSON.stringify(history(verdicts, status, chain)));
  fs.writeFileSync(at("web/alerts.xml"), feed(verdicts, status));
  console.log(`api: ${status.cities.length} stations, ${verdicts.length} verdicts`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) publish();
