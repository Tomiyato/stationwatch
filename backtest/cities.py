"""Out-of-town test of the rule frozen on Paris: score >= 3C AND the reading alone decided the day's high.
1) How often does it fire on a normal year?  2) How many simulated single-reading attacks does it catch?"""
import csv, json, random, statistics as st, sys
from bisect import bisect_left
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
from math import floor
from zoneinfo import ZoneInfo
TH, HOLD = 3.0, 5400            # frozen after Paris
TZ = {"London":"Europe/London","Seoul (Incheon)":"Asia/Seoul","Tokyo":"Asia/Tokyo","Amsterdam":"Europe/Amsterdam","NYC":"America/New_York",
      "Dallas":"America/Chicago","Miami":"America/New_York","Houston":"America/Chicago","Los Angeles":"America/Los_Angeles","Chicago":"America/Chicago",
      "San Francisco":"America/Los_Angeles","Munich":"Europe/Berlin","Milan":"Europe/Rome","Toronto":"America/Toronto","Atlanta":"America/New_York",
      "Denver":"America/Denver","Paris LFPG":"Europe/Paris","Paris LFPB":"Europe/Paris"}
def iem(i): return i[1:] if i[0] == "K" else i
def run(job):
    city, icao, f = job
    tz, us = ZoneInfo(TZ[city]), icao[0] == "K"
    unit = lambda c: floor((c * 9 / 5 + 32 if us else c) + 0.5)      # bucket the market settles in
    obs = defaultdict(dict)
    for r in csv.DictReader(open(f)):
        if r["tmpc"]: obs[r["station"]][int(datetime.fromisoformat(r["valid"]).replace(tzinfo=timezone.utc).timestamp())] = float(r["tmpc"])
    me = obs.pop(iem(icao), {})
    if not me: return city, icao, None
    ts = sorted(me); near = [(sorted(o), o) for o in obs.values() if len(o) > 1000]
    step = st.median(b - a for a, b in zip(ts, ts[1:]))
    need = max(2, round(10800 / step * 2 / 3))
    med = {}
    for t in ts:
        v = []
        for k, o in near:
            i = bisect_left(k, t); c = [x for x in k[max(0, i - 1):i + 1] if abs(x - t) <= 1200]
            if c: v.append(o[min(c, key=lambda x: abs(x - t))])
        if len(v) >= 4: med[t] = st.median(v)
    loc = {t: datetime.fromtimestamp(t, tz) for t in ts}
    days = defaultdict(list)
    for t in ts: days[loc[t].date()].append(t)
    def score(i, v):
        t = ts[i]
        if t not in med: return None
        p = [me[x] - med[x] for x in ts[max(0, i - 12):i] if t - x <= 10800 and x in med]
        return v - med[t] - st.median(p) if len(p) >= need else None
    def decides(i, v):
        t = ts[i]; o = [me[x] for x in days[loc[t].date()] if abs(x - t) > HOLD]
        return bool(o) and unit(v) > unit(max(o))
    idx = {t: i for i, t in enumerate(ts)}
    alarms = defaultdict(list); scored = set()
    for i, t in enumerate(ts):
        s = score(i, me[t])
        if s is None: continue
        scored.add(loc[t].date())
        if s >= TH and decides(i, me[t]): alarms[loc[t].date()].append((round(s, 1), t, me[t], round(med[t], 1)))
    # attacks: one reading between 12:00 and 21:59 local replaced by (day's high + k degrees)
    rnd, caught = random.Random(7), {}
    good = [d for d in sorted(scored) if d not in alarms]
    for k in (1, 2, 3, 4):
        hit = n = 0
        for d in rnd.sample(good, min(200, len(good))):
            c = [t for t in days[d] if 12 <= loc[t].hour <= 21 and t in med]
            if not c: continue
            i = idx[rnd.choice(c)]; v = max(me[x] for x in days[d]) + k
            s = score(i, v)
            if s is None: continue
            n += 1; hit += s >= TH
        caught[k] = (hit, n)
    slow = {}
    for k in (3, 4):
        hit = n = 0
        for d in rnd.sample(good, min(200, len(good))):
            c = [t for t in days[d] if 12 <= loc[t].hour <= 21 and t in med]
            if not c: continue
            i = idx[rnd.choice(c)]; t = ts[i]; v = max(me[x] for x in days[d]) + k; add = v - me[t]
            pre = [x for x in ts[max(0, i - 12):i] if t - x <= 10800]; keep = {x: me[x] for x in pre}
            for x in pre: me[x] += add * (1 - (t - x) / 10800)
            s = max((q for q in [score(idx[x], me[x]) for x in pre] + [score(i, v)] if q is not None), default=None)
            me.update(keep)
            if s is None: continue
            n += 1; hit += s >= TH
        slow[k] = (hit, n)
    return city, icao, dict(near=len(near), days=len(scored), alarms={str(d): max(a) for d, a in alarms.items()}, caught=caught, slow=slow)
if __name__ == "__main__":
    N = json.load(open("data/neighbours.json"))
    import os
    jobs = [(c, N[c]["icao"], f"data/c_{N[c]['icao']}.csv") for c in TZ if c in N and os.path.exists(f"data/c_{N[c]['icao']}.csv")]
    jobs += [("Paris LFPG", "LFPG", "data/2026.csv"), ("Paris LFPB", "LFPB", "data/2026.csv")]
    res = {}
    with ProcessPoolExecutor(4) as ex:
        print(f"{'city':16}{'stn':5}{'near':>4}{'days':>5}{'alarms':>7}  caught when attack adds +1 / +2 / +3 / +4 C to the day's high")
        for city, icao, r in ex.map(run, jobs):
            if not r: print(city, icao, "no data"); continue
            res[city] = r
            print(f"{city:16}{icao:5}{r['near']:4}{r['days']:5}{len(r['alarms']):7}  " + "  ".join(f"{100*h/n:4.0f}%" if n else "  n/a" for h, n in r["caught"].values()), flush=True)
    json.dump(res, open("data/results.json", "w"), indent=1)
    new = {c: r for c, r in res.items() if not c.startswith("Paris")}
    D, A = sum(r["days"] for r in new.values()), sum(len(r["alarms"]) for r in new.values())
    if D: print(f"\nNEW CITIES: {len(new)} cities, {D} city-days, {A} alarms = {100*A/D:.2f}% of days, {365*A/D:.1f} per city per year")
    for k in (1, 2, 3, 4):
        h = sum(r["caught"][k][0] for r in new.values()); n = sum(r["caught"][k][1] for r in new.values())
        if n: print(f"  attack +{k}C: caught {h}/{n} = {100*h/n:.0f}%")
    for k in (3, 4):
        h = sum(r["slow"][k][0] for r in new.values()); n = sum(r["slow"][k][1] for r in new.values())
        if n: print(f"  SLOW 3-hour attack +{k}C: caught {h}/{n} = {100*h/n:.0f}%")
    per = sorted((365 * len(r["alarms"]) / r["days"], c) for c, r in new.items() if r["days"] > 100)
    print("alarms per year:", ", ".join(f"{c} {a:.0f}" for a, c in per), "| median", round(st.median(a for a, _ in per), 1))
    print("Paris LFPG alarms:", res.get("Paris LFPG", {}).get("alarms"))
