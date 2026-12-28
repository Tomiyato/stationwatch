// Rule "neighbours-4". Learned and calibrated on 2025 (see backtest/final.js for the 2026 test).
//
// A reading is unusual when all three are true:
//   1. it alone set the day's high, the number the market settles on;
//   2. it is further above what the neighbours suggest than ordinary readings are at this station,
//      counting both how it moved and how high the day got compared with the neighbours' own highs;
//   3. it also moved at least 2 degrees C away from the plain middle value of the neighbours, so weather that every station feels is not flagged.
// Readings after the suspicious one count too, so the verdict is final only once the local day is over.
import { bucket, median } from "./detector.js";

export const RULE = { version: "neighbours-4", minNeighbours: 4, minMove: 2, highFrom: 15, trainedOn: 2025, alertsPerYear: 4 };
const HOLD = 5400, WINDOW = 10800, STEP = 4500, MATCH = 1200, VIEWS = ["close", "gap", "wide"];
export const VIEW_NAMES = VIEWS;

/** Line up every reading of the station with its neighbours. `near` holds one [[time, value], ...] list per trained neighbour, possibly empty. */
export function prepare({ readings, near, localDay, localHour, fahrenheit }) {
  const pos = near.map(() => 0);
  const R = readings.map(([t, v]) => {
    const vals = [], raw = near.map(() => null);
    near.forEach((n, k) => {
      if (!n.length) return;
      while (pos[k] + 1 < n.length && Math.abs(n[pos[k] + 1][0] - t) <= Math.abs(n[pos[k]][0] - t)) pos[k]++;
      if (Math.abs(n[pos[k]][0] - t) <= MATCH) { vals.push(n[pos[k]][1]); raw[k] = n[pos[k]][1]; }
    });
    const ok = vals.length >= RULE.minNeighbours;
    return { t, v, raw, med: ok ? median(vals) : null, min: ok ? Math.min(...vals) : null, max: ok ? Math.max(...vals) : null, n: vals.length, day: localDay(t), hour: localHour(t) };
  });
  const days = [];
  for (let i = 0; i < R.length; ) { let j = i; while (j < R.length && R[j].day === R[i].day) j++; days.push({ day: R[i].day, from: i, to: j }); i = j; }
  return { V: R.map((r) => r.v), width: near.length, fahrenheit, R, days };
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

/**
 * Three views of reading i, all built from other readings of the same station:
 * close = the readings right beside it, gap = the nearest ones 75-150 minutes away, wide = everything within 3 hours.
 * `skip` holds the other suspicious readings, so a change held for an hour is not compared with itself.
 */
export function context(S, d, i, skip) {
  const { R } = S, t = R[i].t; if (R[i].med === null) return null;
  const wide = [], side = [[null, null], [null, null]];
  const look = (k, s) => { if (R[k].med === null || skip?.includes(k)) return; const lag = Math.abs(R[k].t - t); wide.push(k); if (lag <= STEP) side[0][s] ??= k; else if (lag <= 2 * STEP) side[1][s] ??= k; };
  for (let k = i - 1; k >= 0 && t - R[k].t <= WINDOW; k--) look(k, 0);
  for (let k = i + 1; k <= d.to && k < R.length && R[k].t - t <= WINDOW; k++) look(k, 1);
  if (wide.length < 2) return null;
  const both = (p) => (p[0] !== null && p[1] !== null ? p : null);
  return { wide, close: both(side[0]), gap: both(side[1]) };
}
export const own = (V, i, ks) => { let s = 0; for (const k of ks) s += V[k]; return V[i] - s / ks.length; };
export function around(S, i, ks) {
  const x = new Array(S.width).fill(null); let sum = 0, n = 0;
  for (let j = 0; j < S.width; j++) {
    if (S.R[i].raw[j] === null) continue; let s = 0, c = 0;
    for (const k of ks) if (S.R[k].raw[j] !== null) { s += S.R[k].raw[j]; c++; }
    if (c * 2 >= ks.length) { x[j] = S.R[i].raw[j] - s / c; sum += x[j]; n++; }
  }
  if (n < 3) return null; const m = sum / n;
  return [...x.map((v) => v ?? m), m];
}
/**
 * Inputs for the day's expected high: each neighbour's own high relative to their mean, and the season.
 * Only the hours the station has reported so far count. Returns null when too little is known.
 */
export function highInputs(S, d) {
  const { R } = S, top = new Array(S.width).fill(null), seen = Array.from(top, () => new Set()), hours = new Set();
  for (let i = d.from; i < d.to; i++) {
    const hour = Math.floor(R[i].t / 3600); hours.add(hour);
    for (let j = 0; j < S.width; j++) { const v = R[i].raw[j]; if (v !== null) { seen[j].add(hour); if (top[j] === null || v > top[j]) top[j] = v; } }
  }
  // Neighbours may report less often than the station, so completeness is counted in hours.
  const enough = (j) => top[j] !== null && seen[j].size >= 0.7 * hours.size, ok = top.filter((_, j) => enough(j));
  if (ok.length < RULE.minNeighbours) return null;
  const mean = ok.reduce((a, b) => a + b, 0) / ok.length, year = (R[d.from].t / 31557600) * 2 * Math.PI;
  return { x: [...top.map((v, j) => (enough(j) ? v - mean : 0)), 1, Math.sin(year), Math.cos(year)], mean };
}
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export const block = (h) => (h < 7 ? 0 : h < 11 ? 1 : h < 15 ? 2 : h < 19 ? 3 : 4);

/** How many ordinary deviations reading i sits above what the neighbours suggest, in both views. */
export function surprise(S, model, V, d, i, skip) {
  const c = context(S, d, i, skip); if (!c) return null; const out = {};
  for (const view of VIEWS) { const x = c[view] && around(S, i, c[view]); out[view] = x ? (own(V, i, c[view]) - dot(model[view].w, x)) / model[view].sd[block(S.R[i].hour)] : null; }
  return out;
}


/**
 * The most surprising reading among those that alone set the day's high.
 * While the day is running (`settled` false) the newest reading waits for the next one, and the expected high counts only from 15:00.
 */
export function dayScore(S, model, d, settled = true) {
  const all = deciders(S, S.V, d); let top = -99, at = null, expected = null;
  if (all.length && (settled || S.R[d.to - 1].hour >= RULE.highFrom)) { const q = highInputs(S, d); if (q) expected = q.mean + dot(model.high.w, q.x); }
  for (const i of all) {
    if (!settled && i === S.R.length - 1) continue;
    const z = surprise(S, model.views, S.V, d, i, all); if (!z || z.wide === null) continue;
    const ks = context(S, d, i, all).wide; let usual = 0; for (const k of ks) usual += S.V[k] - S.R[k].med;
    if (S.V[i] - S.R[i].med - usual / ks.length < RULE.minMove) continue;
    const high = expected === null ? 0 : Math.max(-3, Math.min(6, (S.V[i] - expected) / model.high.sd));
    const s = (z.close ?? z.gap ?? z.wide) + z.wide + 2 * high; if (s > top) { top = s; at = i; }
  }
  return { top, at, all, expected };
}

export function hourFormatter(timeZone) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" });
  return (t) => Number(f.format(t * 1000));
}
