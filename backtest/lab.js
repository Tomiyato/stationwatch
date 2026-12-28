// Shared bench for comparing rules. Only readings published before the market settles are used:
// the whole local day plus the first reading of the next day.
import fs from "node:fs";
import { bucket, dayFormatter, median } from "../src/detector.js";
import { TIMEZONES } from "../src/timezones.js";
const dir = new URL("data/", import.meta.url);
export const AROUND = JSON.parse(fs.readFileSync(new URL("neighbours.json", dir)));
const HOLD = 5400, WINDOW = 10800, MATCH = 1200;

/** `ids` fixes which neighbours fill which column, so a model learned on one year reads the next year correctly. */
export function load(files, icao, zone, ids) {
  const all = new Map();
  for (const f of files) for (const line of fs.readFileSync(new URL(f, dir), "utf8").split(/\r?\n/)) {
    const [s, when, temp] = line.split(",");
    if (!temp || s === "station") continue;
    if (!all.has(s)) all.set(s, new Map());
    all.get(s).set(Date.parse(when.replace(" ", "T") + ":00Z") / 1000, Number(temp));
  }
  const own = icao[0] === "K" ? icao.slice(1) : icao, sort = (m) => [...m].sort((a, b) => a[0] - b[0]);
  const me = sort(all.get(own) ?? new Map()); all.delete(own);
  ids ??= [...all.keys()].filter((k) => all.get(k).size > 1000).sort();
  const near = ids.map((k) => sort(all.get(k) ?? new Map())), pos = near.map(() => 0), day = dayFormatter(zone);
  const hourOf = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" });
  const R = me.map(([t, v]) => {
    const vals = [], raw = near.map(() => null);
    near.forEach((n, k) => {
      if (!n.length) return;
      while (pos[k] + 1 < n.length && Math.abs(n[pos[k] + 1][0] - t) <= Math.abs(n[pos[k]][0] - t)) pos[k]++;
      if (Math.abs(n[pos[k]][0] - t) <= MATCH) { vals.push(n[pos[k]][1]); raw[k] = n[pos[k]][1]; }
    });
    return { t, v, raw, med: vals.length >= 4 ? median(vals) : null, day: day(t), hour: Number(hourOf.format(t * 1000)) };
  });
  const days = [];
  for (let i = 0; i < R.length; ) { let j = i; while (j < R.length && R[j].day === R[i].day) j++; days.push({ day: R[i].day, from: i, to: j }); i = j; }
  return { icao, ids, V: R.map((r) => r.v), width: near.length, fahrenheit: icao[0] === "K", R, days: days.filter((d) => { let n = 0; for (let i = d.from; i < d.to; i++) n += R[i].med !== null; return d.to < R.length && n >= 12; }) };
}

/** Statistics for reading i, given the (possibly altered) values V. null = cannot be judged. */
export function stats(S, V, d, i) {
  const { R } = S, t = R[i].t;
  if (R[i].med === null) return null;
  const gap = (k) => V[k] - R[k].med, past = [], both = [];
  for (let k = i - 1; k >= 0 && t - R[k].t <= WINDOW; k--) if (R[k].med !== null) { past.push(gap(k)); both.push(gap(k)); }
  let nextK = null, prevK = null;
  for (let k = i + 1; k <= d.to && k < R.length && R[k].t - t <= WINDOW; k++) if (R[k].med !== null) { both.push(gap(k)); nextK ??= k; }
  for (let k = i - 1; k >= 0 && t - R[k].t <= 4500; k--) if (R[k].med !== null) { prevK = k; break; }
  if (nextK !== null && R[nextK].t - t > 4500) nextK = null;
  return {
    before: past.length >= 2 ? gap(i) - median(past) : null,
    around: both.length >= 3 ? gap(i) - median(both) : null,
    spike: prevK !== null && nextK !== null ? gap(i) - (gap(prevK) + gap(nextK)) / 2 : null,
  };
}

/** Readings that alone set the day's high. Usually none; at most a few. */
export function deciders(S, V, d) {
  const { R } = S, out = [];
  let top = -99; for (let i = d.from; i < d.to; i++) top = Math.max(top, V[i]);
  for (let i = d.from; i < d.to; i++) {
    if (bucket(V[i], S.fahrenheit) < bucket(top, S.fahrenheit) - 1) continue;
    let rest = -99; for (let k = d.from; k < d.to; k++) if (Math.abs(R[k].t - R[i].t) > HOLD) rest = Math.max(rest, V[k]);
    if (rest > -99 && bucket(V[i], S.fahrenheit) > bucket(rest, S.fahrenheit)) out.push(i);
  }
  return out;
}

export function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

/** One simulated change: "spike" = one reading, "hour" = held for an hour, "slow" = warmed over 3 hours. Lifts the day's high by k degrees. */
export function attack(S, d, kind, k, random) {
  const { R, V } = S, spots = [];
  let high = -99; for (let i = d.from; i < d.to; i++) { high = Math.max(high, V[i]); if (R[i].hour >= 12 && R[i].hour <= 21 && R[i].med !== null) spots.push(i); }
  if (!spots.length) return null;
  const i = spots[Math.floor(random() * spots.length)], undo = [], set = (x, v) => { undo.push([x, V[x]]); V[x] = v; };
  const add = high + k - V[i];
  if (kind === "slow") for (let x = i - 1; x >= d.from && R[i].t - R[x].t < WINDOW; x--) set(x, V[x] + add * (1 - (R[i].t - R[x].t) / WINDOW));
  if (kind === "hour") for (let x = i + 1; x < d.to && R[x].t - R[i].t <= 3600; x++) set(x, high + k);
  set(i, high + k);
  return { V, i, undo: () => { for (const [x, v] of undo.reverse()) V[x] = v; } };
}

export const CITIES = ["London", "Amsterdam", "NYC", "Dallas", "Houston", "Los Angeles", "Chicago", "San Francisco", "Munich", "Milan", "Toronto", "Atlanta"];
export const zoneOf = (c) => TIMEZONES[c];
export const has = (f) => fs.existsSync(new URL(f, dir));
