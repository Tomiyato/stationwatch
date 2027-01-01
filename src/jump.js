// Rule "jump-1": an instant alert for an extreme jump, given as soon as the reading arrives.
//
// The main rule (rule.js) waits for the next reading, which takes up to an hour. This one looks only at what is known already.
// The newest reading raises an instant alert when both are true:
//   1. it set a new high for the day, the number the market settles on;
//   2. it rose further than every one of its neighbours did, by more than this station's limit,
//      compared with the previous reading and also compared with the last three hours.
// The next reading decides: the main rule then confirms the alert or it is withdrawn. Final verdicts never depend on this rule.
import { bucket, median } from "./detector.js";

export const JUMP = { version: "jump-1", minNeighbours: 4, minEarlier: 3, trainedOn: 2025, alertsPerYear: 1 };
const WINDOW = 10800, STEP = 4500, MATCH = 1200;

/** The neighbour's reading closest to time t among those taken by `known`. */
function nearest(series, t, known) {
  let lo = 0, hi = series.length, best = null;
  while (lo < hi) { const m = (lo + hi) >> 1; if (series[m][0] < t - MATCH) lo = m + 1; else hi = m; }
  for (let k = lo; k < series.length && series[k][0] <= Math.min(known, t + MATCH); k++) if (!best || Math.abs(series[k][0] - t) <= Math.abs(best[0] - t)) best = series[k];
  return best && best[1];
}

/**
 * How many degrees C reading i rose beyond the neighbour that rose most. Uses nothing reported after it.
 * S and d come from prepare() in rule.js, `near` is the list of neighbour series it was given. Returns null when the reading cannot be judged or set no new high.
 */
export function jump(S, near, d, i, known = Infinity) {
  const { R, V } = S, t = R[i].t; if (i - d.from < JUMP.minEarlier) return null;
  let top = -99; for (let k = d.from; k < i; k++) top = Math.max(top, V[k]);
  if (bucket(V[i], S.fahrenheit) <= bucket(top, S.fahrenheit)) return null;
  const past = []; for (let k = i - 1; k >= 0 && t - R[k].t <= WINDOW; k--) past.push(k);
  if (past.length < 2 || t - R[past[0]].t > STEP) return null;
  const now = [], last = [], earlier = [];
  near.forEach((series, j) => {
    const v = nearest(series, t, known); if (v === null) return;
    const before = R[past[0]].raw[j], all = past.map((k) => R[k].raw[j]).filter((x) => x !== null);
    now.push(v); if (before !== null) last.push(v - before); if (all.length * 2 >= past.length) earlier.push(v - all.reduce((a, b) => a + b, 0) / all.length);
  });
  if (last.length < JUMP.minNeighbours || earlier.length < JUMP.minNeighbours) return null;
  const mean = past.reduce((a, k) => a + V[k], 0) / past.length;
  return { rise: Math.min(V[i] - V[past[0]] - Math.max(...last), V[i] - mean - Math.max(...earlier)), med: median(now), before: top, neighbours: now.length };
}
