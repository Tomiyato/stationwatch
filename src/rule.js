// Rule "neighbours-3". Learned and calibrated on 2025 (see backtest/final.js for the 2026 test).
//
// A reading is unusual when all three are true:
//   1. it alone set the day's high, the number the market settles on;
//   2. it sits further above what the neighbours suggest than ordinary readings do at this station;
//   3. it also moved at least 2 degrees C away from the plain middle value of the neighbours, so weather that every station feels is not flagged.
// Readings after the suspicious one count too, so the verdict is final only once the local day is over.
import { bucket, median } from "./detector.js";

export const RULE = { version: "neighbours-3", minNeighbours: 4, minMove: 2, trainedOn: 2025, alertsPerYear: 4 };
const HOLD = 5400, WINDOW = 10800, FAR = 25200, STEP = 4500, MATCH = 1200, VIEWS = ["close", "gap", "wide"];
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
  // Readings 3 to 7 hours away: a slow change over 3 hours has not touched them.
  const far = [];
  for (let k = i - 1; k >= 0 && t - R[k].t <= FAR; k--) if (t - R[k].t > WINDOW && R[k].med !== null) far.push(k);
  for (let k = i + 1; k <= d.to && k < R.length && R[k].t - t <= FAR; k++) if (R[k].t - t > WINDOW && R[k].med !== null) far.push(k);
  const both = (p) => (p[0] !== null && p[1] !== null ? p : null);
  return { wide, close: both(side[0]), gap: both(side[1]), far: far.length >= 3 ? far : null };
}
export const own = (V, i, ks) => { let s = 0; for (const k of ks) s += V[k]; return V[i] - s / ks.length; };
export function around(S, i, ks, useForecast = false) {
  const x = new Array(S.width).fill(null); let sum = 0, n = 0;
  for (let j = 0; j < S.width; j++) {
    if (S.R[i].raw[j] === null) continue; let s = 0, c = 0;
    for (const k of ks) if (S.R[k].raw[j] !== null) { s += S.R[k].raw[j]; c++; }
    if (c * 2 >= ks.length) { x[j] = S.R[i].raw[j] - s / c; sum += x[j]; n++; }
  }
  if (n < 3) return null; const m = sum / n;
  const out = [...x.map((v) => v ?? m), m];
  if (useForecast) {
    // How much the day-ahead forecast for this place expected each quantity to change between the same moments.
    const f = S.F?.[i]; if (!f || ks.some((k) => !S.F[k])) return null;
    for (let q = 0; q < f.length; q++) { let u = 0; for (const k of ks) u += S.F[k][q]; out.push(f[q] - u / ks.length); }
  }
  return out;
}
/** Attach a forecast to every reading. `hourly` holds [time, temperature, sunshine W/m2, wind speed m/s, wind direction, cloud %] rows. */
export function attachForecast(S, hourly) {
  const rows = new Map(hourly.filter((r) => !r.includes(null)).map(([t, temp, sun, speed, dir, cloud]) => { const a = (dir * Math.PI) / 180; return [t, [temp, sun / 100, (speed * Math.sin(a)) / 3, (speed * Math.cos(a)) / 3, cloud / 50]]; }));
  S.F = S.R.map(({ t }) => { const h = Math.floor(t / 3600) * 3600, a = rows.get(h), b = rows.get(h + 3600), w = (t - h) / 3600; return a && b ? a.map((v, q) => v * (1 - w) + b[q] * w) : null; });
  return S;
}
/**
 * Inputs for the day's high: each neighbour's own high and, if asked, the forecast high, all relative to the neighbours' mean high.
 * Only the hours the station has reported so far count. Returns null when too little is known.
 */
export function highInputs(S, d, useForecast = false) {
  const { R } = S, top = new Array(S.width).fill(null), seen = Array.from(top, () => new Set()), hours = new Set(); let f = null, sun = 0, wx = 0, wy = 0, n = 0;
  for (let i = d.from; i < d.to; i++) {
    const hour = Math.floor(R[i].t / 3600); hours.add(hour);
    for (let j = 0; j < S.width; j++) { const v = R[i].raw[j]; if (v !== null) { seen[j].add(hour); if (top[j] === null || v > top[j]) top[j] = v; } }
    const q = S.F?.[i]; if (q) { n++; f = f === null ? q[0] : Math.max(f, q[0]); sun += q[1]; wx += q[2]; wy += q[3]; }
  }
  // Neighbours may report less often than the station, so completeness is counted in hours.
  const len = d.to - d.from, enough = (j) => top[j] !== null && seen[j].size >= 0.7 * hours.size, ok = top.filter((_, j) => enough(j));
  if (ok.length < RULE.minNeighbours || (useForecast && n < 0.9 * len)) return null;
  const mean = ok.reduce((a, b) => a + b, 0) / ok.length, year = (R[d.from].t / 31557600) * 2 * Math.PI;
  const x = [...top.map((v, j) => (enough(j) ? v - mean : 0)), 1, Math.sin(year), Math.cos(year)];
  if (useForecast) x.push(f - mean, sun / n, wx / n, wy / n);
  return { x, mean };
}
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export const block = (h) => (h < 7 ? 0 : h < 11 ? 1 : h < 15 ? 2 : h < 19 ? 3 : 4);

/** How many ordinary deviations reading i sits above what the neighbours suggest, in both views. */
export function surprise(S, model, V, d, i, skip) {
  const c = context(S, d, i, skip); if (!c) return null; const out = {};
  for (const view of Object.keys(model)) { const x = c[view] && around(S, i, c[view], model[view].forecast); out[view] = x ? (own(V, i, c[view]) - dot(model[view].w, x)) / model[view].sd[block(S.R[i].hour)] : null; }
  return out;
}


/** The most surprising reading among those that alone set the day's high. With `settled` false, the newest reading waits for the next one. */
export function dayScore(S, model, d, settled = true) {
  const all = deciders(S, S.V, d); let top = -99, at = null;
  for (const i of all) {
    if (!settled && i === S.R.length - 1) continue;
    const z = surprise(S, model, S.V, d, i, all); if (!z || z.wide === null) continue;
    const ks = context(S, d, i, all).wide; let usual = 0; for (const k of ks) usual += S.V[k] - S.R[k].med;
    if (S.V[i] - S.R[i].med - usual / ks.length < RULE.minMove) continue;
    const s = (z.close ?? z.gap ?? z.wide) + z.wide; if (s > top) { top = s; at = i; }
  }
  return { top, at, all };
}

export function hourFormatter(timeZone) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" });
  return (t) => Number(f.format(t * 1000));
}
