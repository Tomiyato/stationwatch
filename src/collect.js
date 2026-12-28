// Fetch recent METARs, judge every city, write web/data/status.json and append finished days to data/verdicts.jsonl
import fs from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { analyse, bucket, dayFormatter, RULE } from "./detector.js";
import { isRoutine, temperature } from "./metar.js";
import { TIMEZONES } from "./timezones.js";

const root = new URL("../", import.meta.url);
const CITIES = JSON.parse(fs.readFileSync(new URL("src/cities.json", root)));
const STORE = new URL("data/observations.json", root), VERDICTS = new URL("data/verdicts.jsonl", root);
const API = "https://aviationweather.gov/api/data/metar", PAGE_LIMIT = 400, KEEP = 60 * 3600;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(ids, hours, attempt = 0) {
  let res;
  try {
    res = await fetch(`${API}?ids=${ids.join(",")}&format=json&hours=${hours}`, { headers: { "User-Agent": "stationwatch/0.1" }, signal: AbortSignal.timeout(20000) });
  } catch (e) { res = { ok: false, status: e.name }; }
  if (res.status === 204) return [];
  if (!res.ok) {
    if (attempt >= 3) throw new Error(`METAR service answered ${res.status}`);
    await sleep((res.status === 429 ? 10000 : 1500) * (attempt + 1));
    return request(ids, hours, attempt + 1);
  }
  const text = await res.text();
  const rows = text ? JSON.parse(text) : [];
  // The service silently cuts answers at 400 records, so a full page means: ask for fewer stations.
  if (rows.length >= PAGE_LIMIT) {
    if (ids.length === 1) return rows;
    const half = ids.length >> 1;
    return [...(await request(ids.slice(0, half), hours)), ...(await request(ids.slice(half), hours))];
  }
  return rows;
}

async function fetchAll(ids, hours) {
  const size = Math.max(2, Math.floor(PAGE_LIMIT / (hours * 2.6))), jobs = [], rows = [], failed = [];
  for (let i = 0; i < ids.length; i += size) jobs.push(ids.slice(i, i + size));
  await Promise.all([0, 1, 2].map(async () => {
    for (let job; (job = jobs.shift()); ) {
      try { rows.push(...(await request(job, hours))); } catch (e) { failed.push(`${job[0]}+${job.length - 1}: ${e.message}`); }
      await sleep(150);
    }
  }));
  return { rows, failed };
}

const write = (url, text) => { const tmp = new URL(url.href + ".tmp"); fs.writeFileSync(tmp, text); fs.renameSync(tmp, url); };
const round1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);

/** Judge one local day. `over` means the station has already reported on the following day. */
export function judge(points, alarms, day, over, step) {
  const own = points.filter((p) => p.day === day);
  if (!own.length) return null;
  const scored = own.filter((p) => p.score !== null).length;
  const high = own.reduce((a, b) => (b.v > a.v ? b : a));
  const alarm = alarms.filter((a) => a.day === day).sort((a, b) => b.score - a.score)[0] ?? null;
  const expected = over ? 86400 / step : own.length;
  const status = alarm ? "unusual" : scored / expected >= 0.6 ? "normal" : "insufficient";
  return { day, final: over, status, high: { t: high.t, v: high.v }, checked: scored, readings: own.length,
    alarm: alarm && { t: alarm.t, v: alarm.v, med: round1(alarm.med), score: round1(alarm.score), without: alarm.without } };
}

export async function collect(now = Math.floor(Date.now() / 1000)) {
  const store = fs.existsSync(STORE) ? JSON.parse(fs.readFileSync(STORE)) : { updated: 0, stations: {} };
  const gap = (now - store.updated) / 3600, hours = gap > 48 ? 50 : Math.ceil(gap) + 2;
  let ids = [...new Set(CITIES.flatMap((c) => [c.icao, ...(c.neighbours.length >= RULE.minNeighbours ? c.neighbours.map((n) => n.icao) : [])]))];
  // First run: many listed stations are silent, so find the live ones before asking for two days of history.
  if (hours > 12) ids = [...new Set((await fetchAll(ids, 3)).rows.map((r) => r.icaoId))];
  const { rows, failed } = await fetchAll(ids, hours);
  if (!rows.length) throw new Error(`No observations received. ${failed[0] ?? ""}`);

  for (const r of rows) {
    const v = temperature(r);
    if (v === null || !isRoutine(r) || r.obsTime > now + 600) continue;
    (store.stations[r.icaoId] ??= {})[r.obsTime] = v;       // a later correction replaces the earlier value
  }
  for (const s of Object.values(store.stations)) for (const t of Object.keys(s)) if (now - t > KEEP) delete s[t];
  // If some requests failed, keep the old mark so the next run asks for the same hours again.
  if (!failed.length) store.updated = now;
  write(STORE, JSON.stringify(store));

  const seen = new Set(fs.existsSync(VERDICTS) ? fs.readFileSync(VERDICTS, "utf8").split("\n").filter(Boolean).map((l) => { const v = JSON.parse(l); return `${v.icao} ${v.day}`; }) : []);
  const series = (icao) => Object.entries(store.stations[icao] ?? {}).map(([t, v]) => [Number(t), v]).sort((a, b) => a[0] - b[0]);
  const cities = CITIES.map((c) => {
    const readings = series(c.icao), live = c.neighbours.map((n) => ({ ...n, data: series(n.icao) })).filter((n) => n.data.length && now - n.data.at(-1)[0] < 3 * 3600).slice(0, 8);
    const timezone = TIMEZONES[c.tzKey], localDay = dayFormatter(timezone), fahrenheit = c.icao[0] === "K";
    const base = { city: c.city, icao: c.icao, station: c.station, timezone, fahrenheit, neighbours: live.map(({ icao, km, name }) => ({ icao, km, name })) };
    if (readings.length < 3) return { ...base, today: null, yesterday: null, last: null, points: [] };
    const { points, alarms, step } = analyse({ readings, neighbours: live.map((n) => n.data), localDay, fahrenheit });
    const last = points.at(-1), today = localDay(now), yesterday = localDay(now - 86400);
    const past = judge(points, alarms, yesterday, last.day > yesterday, step);
    if (past?.final && !seen.has(`${c.icao} ${yesterday}`)) {
      const used = points.filter((p) => p.day === yesterday).map((p) => [p.t, p.v, p.med, round1(p.score)]);
      const verdict = { icao: c.icao, city: c.city, day: yesterday, status: past.status, settlesAt: bucket(past.high.v, fahrenheit), unit: fahrenheit ? "F" : "C", alarm: past.alarm, checked: past.checked, readings: past.readings, neighbours: live.map((n) => n.icao), rule: RULE.version, dataHash: createHash("sha256").update(JSON.stringify(used)).digest("hex"), recordedAt: now };
      fs.mkdirSync(new URL("data/evidence/", root), { recursive: true });
      fs.writeFileSync(new URL(`data/evidence/${yesterday}-${c.icao}.json`, root), JSON.stringify(used));
      fs.appendFileSync(VERDICTS, JSON.stringify(verdict) + "\n");
    }
    return { ...base, today: judge(points, alarms, today, false, step), yesterday: past, last: { t: last.t, v: last.v, med: round1(last.med), n: last.n },
      points: points.filter((p) => now - p.t < 36 * 3600).map((p) => [p.t, p.v, round1(p.med), p.min, p.max]) };
  });
  fs.mkdirSync(new URL("web/data/", root), { recursive: true });
  write(new URL("web/data/status.json", root), JSON.stringify({ updated: now, rule: RULE, failed: failed.length, cities }));
  return { rows: rows.length, failed, hours, cities };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = Date.now(), r = await collect(), count = {};
  for (const c of r.cities) { const s = c.today?.status ?? "no data"; count[s] = (count[s] ?? 0) + 1; }
  console.log(`${r.rows} records for ${r.hours} h in ${((Date.now() - t) / 1000).toFixed(1)} s, failed requests: ${r.failed.length}`, count);
  if (r.failed.length) console.log(r.failed.slice(0, 3).join("\n"));
}
