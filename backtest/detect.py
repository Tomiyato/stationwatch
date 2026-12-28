"""Does a neighbour-based check catch the suspected 2026 Paris CDG sensor tampering?

Calibrate on 2025 only, then run untouched on 2026. Standard library only.
score = (station - median of neighbours) - (median of the same gap over the previous 3 h)
Only past data is used, so the check could run live.
"""
import csv, glob, statistics as st
from datetime import datetime, timedelta
from collections import defaultdict

def load(pattern):
    d = defaultdict(dict)
    for f in glob.glob(pattern):
        for r in csv.DictReader(open(f)):
            if r["tmpc"]:
                d[r["station"]][datetime.strptime(r["valid"], "%Y-%m-%d %H:%M")] = float(r["tmpc"])
    return d

def paris_day(t):
    def last_sunday(m):
        x = datetime(t.year, m, 31, 1)
        return x - timedelta(days=(x.weekday() + 1) % 7)
    return (t + timedelta(hours=2 if last_sunday(3) <= t < last_sunday(10) else 1)).date()

def score(d):
    out = []
    for s in d:
        gap, high = {}, {}
        for t in sorted(d[s]):
            v, day = d[s][t], paris_day(t)
            new_high = v > high.get(day, -99)
            prev_high = high.get(day)
            high[day] = max(v, high.get(day, -99))
            near = [d[n][t] for n in d if n != s and t in d[n]]
            if len(near) < 4:
                continue
            gap[t] = v - st.median(near)
            past = [gap[p] for k in range(1, 7) if (p := t - timedelta(minutes=30 * k)) in gap]
            if len(past) >= 4:
                out.append((gap[t] - st.median(past), s, t, v, st.median(near), new_high and prev_high is not None))
    return out

cal, test = score(load("data/2025?.csv")), score(load("data/2026.csv"))
print(f"scored readings: 2025={len(cal)}  2026={len(test)}")
print("\nthreshold | 2025 alarms (all / sets new daily high) | 2026 alarms (all / new high)")
for th in (2, 2.5, 3, 3.5, 4, 4.5, 5, 6):
    a = [x for x in cal if x[0] >= th]; b = [x for x in test if x[0] >= th]
    print(f"{th:9} | {len(a):6} / {sum(x[5] for x in a):4} | {len(b):6} / {sum(x[5] for x in b):4}")
# rule fixed in advance: lowest threshold giving <=1 new-high alarm per station per year in 2025
n = len({x[1] for x in cal})
th = next(t for t in (2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 99) if sum(x[5] and x[0] >= t for x in cal) <= n)
print(f"\nchosen on 2025: threshold {th}")
hits = sorted((x for x in test if x[0] >= th and x[5]), key=lambda x: x[2])
print("2026 new-high alarms:")
for sc, s, t, v, m, _ in hits:
    print(f"  {t} UTC {s} {v:.0f}C neighbours {m:.1f}C score {sc:+.1f}")
print("\nLFPG on the reported days (max score, any reading):")
for day in ("2026-04-06", "2026-04-15", "2026-04-19"):
    r = max(x for x in test if x[1] == "LFPG" and str(paris_day(x[2])) == day)
    print(f"  {day}: {r[2]:%H:%M} UTC {r[3]:.0f}C vs {r[4]:.1f}C score {r[0]:+.1f} new_high={r[5]} rank among LFPG 2026: "
          f"{1 + sum(x[0] > r[0] for x in test if x[1] == 'LFPG')}")
