// Fetch recent METARs, judge every city, write web/data/status.json and append finished days to data/verdicts.jsonl
import fs from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { bucket, dayFormatter, median } from "./detector.js";
import { dayScore, hourFormatter, prepare, RULE } from "./rule.js";
import { JUMP, jump } from "./jump.js";
import { isRoutine, temperature } from "./metar.js";
import { TIMEZONES } from "./timezones.js";
import { expectation } from "./market.js";

const root = new URL("../", import.meta.url);
const CITIES = JSON.parse(fs.readFileSync(new URL("src/cities.json", root)));
const MODELS = JSON.parse(fs.readFileSync(new URL("src/models.json", root)));
const LIMITS = JSON.parse(fs.readFileSync(new URL("src/jump-limits.json", root)));
const STORE = new URL("data/observations.json", root), VERDICTS = new URL("data/verdicts.jsonl", root), ALERTS = new URL("data/alerts.jsonl", root);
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

/**
 * Judge one local day. `over` means the station has already reported on the following day, so nothing can change any more.
 * `instant` = { near, limit } also lets the newest reading of a running day raise an alert at once, before the next one confirms it.
 */
export function judge(S, model, day, over, step, instant) {
  const d = S.days.find((x) => x.day === day);
  if (!d) return null;
  const own = S.R.slice(d.from, d.to), checked = own.filter((r) => r.med !== null).length;
  const high = own.reduce((a, b) => (b.v > a.v ? b : a));
  const { top, at, all } = model ? dayScore(S, model, d, over) : { top: -99, at: null, all: [] };
  const limit = model && (over ? model.limit : model.runningLimit);      // a day that is still running needs a clearer signal
  const hit = model && top > limit ? S.R[at] : null;
  const rest = hit && own.filter((r) => !all.some((i) => Math.abs(S.R[i].t - r.t) <= 5400)).map((r) => r.v);
  const i = d.to - 1, j = !hit && !over && model && instant && i === S.R.length - 1 ? jump(S, instant.near, d, i) : null, sudden = j && j.rise > instant.limit ? j : null;
  const status = hit || sudden ? "unusual" : model && checked / (over ? 86400 / step : own.length) >= 0.6 ? "normal" : "insufficient";
  return { day, final: over, status, high: { t: high.t, v: high.v }, checked, readings: own.length,
    alarm: sudden ? { t: S.R[i].t, v: S.R[i].v, med: round1(sudden.med), score: round1(sudden.rise), limit: instant.limit, without: sudden.before, instant: true } : hit && { t: hit.t, v: hit.v, med: round1(hit.med), score: round1(top), limit: round1(limit), without: rest.length ? Math.max(...rest) : null } };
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
  // Ask the market once per suspicious reading and remember the answer. A failure never blocks the verdict; it is tried again next time.
  store.market = Object.fromEntries(Object.entries(store.market ?? {}).filter(([, m]) => now - m.t < KEEP));
  const ask = async (c, verdict) => {
    if (!verdict?.alarm) return;
    const { t, v } = verdict.alarm, key = `${c.icao} ${t} ${v}`;
    try {
      const m = store.market[key] ?? { t, ...(await expectation({ city: c.city, icao: c.icao, day: verdict.day, value: v, t })) };
      if (m.chance !== undefined) store.market[key] = m;       // without an answer, ask again next time
      const { t: _, ...rest } = m; verdict.alarm.market = rest;
    } catch (e) { console.log(`market ${key}: ${e.message}`); }
  };
  // Alerts can be withdrawn while the day runs, so each one is written down with the time it was first raised.
  const noted = new Set(fs.existsSync(ALERTS) ? fs.readFileSync(ALERTS, "utf8").split("\n").filter(Boolean).map((l) => { const a = JSON.parse(l); return `${a.icao} ${a.t} ${a.rule}`; }) : []), raised = [];
  const note = (c, d) => {
    const { t, v, med, score, limit, instant } = d.alarm, rule = instant ? JUMP.version : RULE.version;
    if (!noted.has(`${c.icao} ${t} ${rule}`)) raised.push({ icao: c.icao, city: c.city, day: d.day, t, v, med, score, limit, rule, raisedAt: now });
  };
  const cities = await Promise.all(CITIES.map(async (c) => {
    const readings = series(c.icao), model = MODELS[c.icao], timezone = TIMEZONES[c.tzKey], fahrenheit = c.icao[0] === "K";
    const ids = model?.neighbours ?? c.neighbours.slice(0, 8).map((n) => n.icao), near = ids.map(series);
    const live = c.neighbours.filter((n) => { const k = ids.indexOf(n.icao); return k >= 0 && near[k].length && now - near[k].at(-1)[0] < 3 * 3600; });
    const base = { city: c.city, icao: c.icao, station: c.station, timezone, fahrenheit, neighbours: live.map(({ icao, km, name }) => ({ icao, km, name })) };
    if (readings.length < 3) return { ...base, today: null, yesterday: null, last: null, points: [] };
    const localDay = dayFormatter(timezone), S = prepare({ readings, near, localDay, localHour: hourFormatter(timezone), fahrenheit });
    const step = median(readings.slice(1).map((r, i) => r[0] - readings[i][0]));
    const last = S.R.at(-1), today = localDay(now), yesterday = localDay(now - 86400);
    const instant = LIMITS[c.icao] && { near, limit: LIMITS[c.icao] };
    const past = judge(S, model, yesterday, last.day > yesterday, step, instant);
    const current = judge(S, model, today, false, step, instant);
    await ask(c, past); await ask(c, current);
    for (const d of [past, current]) if (d?.alarm && !d.final) note(c, d);
    if (past?.final && !seen.has(`${c.icao} ${yesterday}`)) {
      // Everything the verdict depends on: the day, the 3 hours before it and the first reading after it.
      const d = S.days.find((x) => x.day === yesterday), from = S.R[d.from].t - 10800;
      const used = S.R.slice(0, d.to + 1).filter((r) => r.t >= from).map((r) => [r.t, r.v, ...r.raw]);
      const verdict = { icao: c.icao, city: c.city, day: yesterday, status: past.status, settlesAt: bucket(past.high.v, fahrenheit), unit: fahrenheit ? "F" : "C", alarm: past.alarm, checked: past.checked, readings: past.readings, neighbours: ids, rule: RULE.version, dataHash: createHash("sha256").update(JSON.stringify(used)).digest("hex"), recordedAt: now };
      fs.mkdirSync(new URL("data/evidence/", root), { recursive: true });
      fs.writeFileSync(new URL(`data/evidence/${yesterday}-${c.icao}.json`, root), JSON.stringify(used));
      fs.appendFileSync(VERDICTS, JSON.stringify(verdict) + "\n");
    }
    return { ...base, today: current, yesterday: past, last: { t: last.t, v: last.v, med: round1(last.med), n: last.n },
      points: S.R.filter((r) => now - r.t < (past?.alarm ? 54 : 36) * 3600).map((r) => [r.t, r.v, round1(r.med), r.min, r.max]) };
  }));
  write(STORE, JSON.stringify(store));
  fs.appendFileSync(ALERTS, raised.map((a) => JSON.stringify(a) + "\n").join(""));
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
