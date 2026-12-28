"""Second signal: how unlikely did Polymarket think the final outcome was just before the sensor jumped?
Checks every LFPG sensor alarm (score >= 3) while Paris markets settled on LFPG (1 Jan - 18 Apr 2026)."""
import json, io, contextlib, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
with contextlib.redirect_stdout(io.StringIO()):
    import detect as D

def get(u):
    r = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 research-script"})
    return json.load(urllib.request.urlopen(r, timeout=20))

def check(day):
    slug = f"highest-temperature-in-paris-on-{day:%B}-{day.day}-{day.year}".lower()
    ev = get(f"https://gamma-api.polymarket.com/events/slug/{slug}")
    ev = [ev]
    if not ev[0]:
        return day, None
    for m in ev[0]["markets"]:
        if json.loads(m["outcomePrices"])[0] in ("1", "1.0"):
            tok = json.loads(m["clobTokenIds"])[0]
            t0 = int(datetime(day.year, day.month, day.day, tzinfo=timezone.utc).timestamp())
            h = get(f"https://data-api.polymarket.com/v2/prices-history?token_id={tok}&start={t0}&end={t0+108000}&bucket_seconds=600&limit=500")["data"]
            h = h if isinstance(h, list) else next(v for v in h.values() if isinstance(v, list))
            if h and "p" not in h[0]:
                tk = next(k for k in ("t", "timestamp", "ts", "time") if k in h[0]); pk = next(k for k in ("price", "close", "c") if k in h[0])
                h = [{"t": x[tk], "p": x[pk]} for x in h]
            return day, (m["groupItemTitle"], ev[0].get("volume"), m.get("resolutionSource") or ev[0].get("resolutionSource"), h)
    return day, "no winner found"

rows = [x for x in D.test if x[1] == "LFPG" and x[2] < datetime(2026, 4, 19)]
first = {}
for x in sorted((x for x in rows if x[0] >= 3), key=lambda x: x[2]):
    first.setdefault(D.paris_day(x[2]), x)
print("LFPG days scored:", len({D.paris_day(x[2]) for x in rows}), " days with sensor score >= 3:", len(first))
def safe(d):
    try: return check(d)
    except Exception as e: return d, f"{type(e).__name__}: {e}"
with ThreadPoolExecutor(4) as ex:
    for day, r in ex.map(safe, first):
        sc, _, t, v, m, nh = first[day]
        head = f"{day} {t:%H:%M}UTC sensor {v:.0f}C neighbours {m:.0f}C score {sc:+.1f}"
        if not isinstance(r, tuple): print(head, "| market:", r); continue
        name, vol, src, h = r
        ts = t.replace(tzinfo=timezone.utc).timestamp()
        before = [p["p"] for p in h if ts - 7200 <= p["t"] <= ts - 3600]
        after = [p["p"] for p in h if ts <= p["t"] <= ts + 5400]
        print(head, f"| max within 90 min after: {max(after) if after else 'n/a'} | settled '{name}', price 1-2h before: {min(before) if before else 'n/a'}, volume ${float(vol or 0):,.0f}, src {src}")
