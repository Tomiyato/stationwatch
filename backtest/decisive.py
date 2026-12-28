"""Alarm only if the suspicious reading alone decided the day's high (what the market settles on)."""
import io, contextlib
from collections import defaultdict
with contextlib.redirect_stdout(io.StringIO()):
    import detect as D
def decisive(rows, pattern):
    obs, days = D.load(pattern), defaultdict(list)
    for s in obs:
        for t, v in obs[s].items(): days[s, D.paris_day(t)].append((v, t))
    out = []
    for sc, s, t, v, m, _ in rows:
        others = [x for x, u in days[s, D.paris_day(t)] if abs((u - t).total_seconds()) > 5400]
        if others and v > max(others): out.append((sc, s, t, v, m, max(others)))
    return out, len(days)
for name, rows, pat in (("2025", D.cal, "data/2025?.csv"), ("2026", D.test, "data/2026.csv")):
    dec, n = decisive(rows, pat)
    print(f"\n{name}: {n} station-days")
    for th in (2, 2.5, 3, 3.5, 4, 5):
        h = {(x[1], D.paris_day(x[2])) for x in dec if x[0] >= th}
        print(f"  score>={th}: {len(h):3} decisive alarms, LFPG {sum(s == 'LFPG' for s, _ in h)}")
    for x in sorted((x for x in dec if x[0] >= 3), key=lambda x: x[2]):
        print(f"    {x[2]} {x[1]} {x[3]:.0f}C neighbours {x[4]:.0f}C, day's high without it {x[5]:.0f}C, score {x[0]:+.1f}")
