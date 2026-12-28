// Learns, per station, how much a reading usually moves when its neighbours move (ridge regression).
import { VIEW_NAMES as VIEWS, around, block, context, dot, highInputs, own, surprise } from "../src/rule.js";
export { dot, surprise };

function solve(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x; }
function ridge(X, y, lambda) { const n = X[0].length, A = Array.from({ length: n }, (_, i) => { const r = new Array(n).fill(0); r[i] = lambda * X.length; return r; }), b = new Array(n).fill(0); X.forEach((x, r) => { for (let i = 0; i < n; i++) { b[i] += x[i] * y[r]; for (let j = 0; j < n; j++) A[i][j] += x[i] * x[j]; } }); return solve(A, b); }
/** `forecast` adds the day-ahead forecast to the inputs; `far` adds the comparison with readings 3 to 7 hours away. */
export function fit(S, days, { forecast = false, far = false, lambda = 0.05 } = {}) {
  const out = {};
  for (const view of far ? [...VIEWS, "far"] : VIEWS) {
    const X = [], y = [], at = [];
    for (const d of days) for (let i = d.from; i < d.to; i++) { const c = context(S, d, i); if (!c?.[view]) continue; const x = around(S, i, c[view], forecast); if (x) { X.push(x); y.push(own(S.V, i, c[view])); at.push(i); } }
    if (X.length < 500) return null;
    const w = ridge(X, y, lambda), errs = [[], [], [], [], []];
    X.forEach((x, r) => errs[block(S.R[at[r]].hour)].push((y[r] - dot(w, x)) ** 2));
    out[view] = { ...(forecast && { forecast }), w, sd: errs.map((e) => Math.max(0.2, Math.sqrt(e.reduce((a, b) => a + b, 0) / Math.max(1, e.length)))) };
  }
  return out;
}

/** Small logistic regression, used to weigh the views against each other. */
export function logistic(X, y, weight, rounds = 400, rate = 0.3) {
  const n = X[0].length, w = new Array(n).fill(0); let total = 0; for (const v of weight) total += v;
  const scale = X[0].map((_, j) => Math.sqrt(X.reduce((s, x, r) => s + weight[r] * x[j] * x[j], 0) / total) || 1);
  for (let k = 0; k < rounds; k++) { const g = new Array(n).fill(0); X.forEach((x, r) => { let z = 0; for (let j = 0; j < n; j++) z += (w[j] * x[j]) / scale[j]; const e = (1 / (1 + Math.exp(-z)) - y[r]) * weight[r]; for (let j = 0; j < n; j++) g[j] += (e * x[j]) / scale[j]; }); for (let j = 0; j < n; j++) w[j] -= rate * (g[j] / total + 1e-4 * w[j]); }
  return w.map((v, j) => v / scale[j]);
}

/** Scores above this were seen about `perYear` times a year. -99 marks days with nothing to judge. */
export const cutoff = (scores, perYear = 4) => [...scores].sort((a, b) => b - a)[Math.round((perYear * scores.length) / 365)];
/** Halfway between the station's own cutoff and the shared one. A station with too few candidate days has no cutoff of its own. */
export const limitFor = (own, shared) => (own > -99 ? (own + shared) / 2 : shared);

/** Expected high of the day. The spread is measured on days the fit did not see. */
export function fitHigh(S, days, { forecast = false, lambda = 0.02 } = {}) {
  const rows = []; for (const d of days) { const q = highInputs(S, d, forecast); if (!q) continue; let top = -99; for (let i = d.from; i < d.to; i++) top = Math.max(top, S.V[i]); rows.push([q.x, top - q.mean]); }
  if (rows.length < 80) return null;
  let e = 0; for (let k = 0; k < 5; k++) { const w = ridge(rows.filter((_, r) => r % 5 !== k).map((r) => r[0]), rows.filter((_, r) => r % 5 !== k).map((r) => r[1]), lambda); rows.forEach(([x, y], r) => { if (r % 5 === k) e += (y - dot(w, x)) ** 2; }); }
  return { ...(forecast && { forecast }), w: ridge(rows.map((r) => r[0]), rows.map((r) => r[1]), lambda), sd: Math.sqrt(e / rows.length) };
}
