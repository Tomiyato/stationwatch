// Expected change at a station from the changes at its neighbours, learned per station with ridge regression.
const VIEWS = ["close", "gap", "wide"], WINDOW = 10800, STEP = 4500;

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
const own = (V, i, ks) => { let s = 0; for (const k of ks) s += V[k]; return V[i] - s / ks.length; };
function around(S, i, ks) {
  const x = new Array(S.width).fill(null); let sum = 0, n = 0;
  for (let j = 0; j < S.width; j++) {
    if (S.R[i].raw[j] === null) continue; let s = 0, c = 0;
    for (const k of ks) if (S.R[k].raw[j] !== null) { s += S.R[k].raw[j]; c++; }
    if (c * 2 >= ks.length) { x[j] = S.R[i].raw[j] - s / c; sum += x[j]; n++; }
  }
  if (n < 3) return null; const m = sum / n;
  return [...x.map((v) => v ?? m), m];
}
function solve(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x; }
function ridge(X, y, lambda) { const n = X[0].length, A = Array.from({ length: n }, (_, i) => { const r = new Array(n).fill(0); r[i] = lambda * X.length; return r; }), b = new Array(n).fill(0); X.forEach((x, r) => { for (let i = 0; i < n; i++) { b[i] += x[i] * y[r]; for (let j = 0; j < n; j++) A[i][j] += x[i] * x[j]; } }); return solve(A, b); }
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const block = (h) => (h < 7 ? 0 : h < 11 ? 1 : h < 15 ? 2 : h < 19 ? 3 : 4);

export function fit(S, days) {
  const out = {};
  for (const view of VIEWS) {
    const X = [], y = [], at = [];
    for (const d of days) for (let i = d.from; i < d.to; i++) { const c = context(S, d, i); if (!c?.[view]) continue; const x = around(S, i, c[view]); if (x) { X.push(x); y.push(own(S.V, i, c[view])); at.push(i); } }
    if (X.length < 500) return null;
    const w = ridge(X, y, 0.05), errs = [[], [], [], [], []];
    X.forEach((x, r) => errs[block(S.R[at[r]].hour)].push((y[r] - dot(w, x)) ** 2));
    out[view] = { w, sd: errs.map((e) => Math.max(0.2, Math.sqrt(e.reduce((a, b) => a + b, 0) / Math.max(1, e.length)))) };
  }
  return out;
}

/** How many ordinary deviations reading i sits above what the neighbours suggest, in both views. */
export function surprise(S, model, V, d, i, skip) {
  const c = context(S, d, i, skip); if (!c) return null; const out = {};
  for (const view of VIEWS) { const x = c[view] && around(S, i, c[view]); out[view] = x ? (own(V, i, c[view]) - dot(model[view].w, x)) / model[view].sd[block(S.R[i].hour)] : null; }
  return out;
}

/** Small logistic regression, used to weigh the views against each other. */
export function logistic(X, y, weight, rounds = 400, rate = 0.3) {
  const n = X[0].length, w = new Array(n).fill(0); let total = 0; for (const v of weight) total += v;
  const scale = X[0].map((_, j) => Math.sqrt(X.reduce((s, x, r) => s + weight[r] * x[j] * x[j], 0) / total) || 1);
  for (let k = 0; k < rounds; k++) { const g = new Array(n).fill(0); X.forEach((x, r) => { let z = 0; for (let j = 0; j < n; j++) z += (w[j] * x[j]) / scale[j]; const e = (1 / (1 + Math.exp(-z)) - y[r]) * weight[r]; for (let j = 0; j < n; j++) g[j] += (e * x[j]) / scale[j]; }); for (let j = 0; j < n; j++) w[j] -= rate * (g[j] / total + 1e-4 * w[j]); }
  return w.map((v, j) => v / scale[j]);
}
export { dot };
