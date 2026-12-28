// The rule, frozen on Paris data and tested unchanged on 12 other cities.
// A reading is unusual when both are true:
//   1. it moved 3 C or more away from the neighbours compared with the previous 3 hours;
//   2. it alone set the day's high, the number the market settles on.
export const RULE = { version: "paris-1", threshold: 3, holdSec: 5400, windowSec: 10800, matchSec: 1200, minNeighbours: 4 };

export function median(values) {
  const s = [...values].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** The whole-degree bucket a market settles in. Halves round up, as in the market rules. */
export const bucket = (celsius, fahrenheit) => Math.floor((fahrenheit ? (celsius * 9) / 5 + 32 : celsius) + 0.5);

function nearest(series, t, maxGap) {
  let lo = 0, hi = series.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (series[mid][0] < t) lo = mid + 1; else hi = mid; }
  const before = series[lo - 1], after = series[lo];
  const pick = !before ? after : !after ? before : t - before[0] <= after[0] - t ? before : after;
  return pick && Math.abs(pick[0] - t) <= maxGap ? pick[1] : null;
}

/**
 * readings:   [[unixSeconds, celsius], ...] for the settling station, sorted by time
 * neighbours: the same shape, one array per neighbouring station
 * localDay:   unixSeconds -> "YYYY-MM-DD" at the station
 */
export function analyse({ readings, neighbours, localDay, fahrenheit = false, rule = RULE }) {
  if (readings.length < 3) return { points: [], alarms: [], step: null };
  const step = median(readings.slice(1).map((r, i) => r[0] - readings[i][0]));
  const need = Math.max(2, Math.round(((rule.windowSec / step) * 2) / 3));

  const points = readings.map(([t, v]) => {
    const near = neighbours.map((n) => nearest(n, t, rule.matchSec)).filter((x) => x !== null);
    const enough = near.length >= rule.minNeighbours;
    return { t, v, day: localDay(t), n: near.length, med: enough ? median(near) : null,
      min: enough ? Math.min(...near) : null, max: enough ? Math.max(...near) : null, score: null };
  });

  points.forEach((p, i) => {
    if (p.med === null) return;
    const past = points.slice(Math.max(0, i - 12), i).filter((q) => q.med !== null && p.t - q.t <= rule.windowSec);
    if (past.length >= need) p.score = p.v - p.med - median(past.map((q) => q.v - q.med));
  });

  const byDay = Map.groupBy(points, (p) => p.day);
  const alarms = [];
  for (const p of points) {
    if (p.score === null || p.score < rule.threshold) continue;
    const rest = byDay.get(p.day).filter((q) => Math.abs(q.t - p.t) > rule.holdSec).map((q) => q.v);
    if (!rest.length) continue;
    const without = Math.max(...rest);
    if (bucket(p.v, fahrenheit) > bucket(without, fahrenheit)) alarms.push({ ...p, without });
  }
  return { points, alarms, step };
}

export function dayFormatter(timeZone) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (t) => f.format(t * 1000);
}
