"""Download prices for the city-days listed by market-days.js. Read-only, four requests at a time, resumable.
Keeps only outcomes at or above the day's real high: those are the ones a raised reading could win."""
import json, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
os.chdir(os.path.dirname(os.path.abspath(__file__)))
from polymarket import event, prices
def span(title):
    """'48-49°F' -> (48, 49); '56°F or higher' -> (56, 999); '9°C' -> (9, 9)"""
    n = [int(x) for x in re.findall(r"(?<![\d])-?\d+", re.sub(r"(?<=\d)\s*-\s*(?=\d)", " ", title.replace("°F to ", " ")))]
    if "higher" in title or "above" in title: return n[0], 999
    if "below" in title or "lower" in title: return -999, n[0]
    return n[0], n[-1]
def one(j):
    path = f"data/prices/{j['icao']}-{j['day']}.json"
    if os.path.exists(path): return "have"
    try:
        e = event(j["city"], date.fromisoformat(j["day"]))
        if not e: out = None
        else:
            fahrenheit = "°F" in e["markets"][1]["groupItemTitle"]; v = j["high"] * 9 / 5 + 32 if fahrenheit else j["high"]; out = []
            for m in e["markets"]:
                lo, hi = span(m["groupItemTitle"]); won = str(json.loads(m.get("outcomePrices") or '["0"]')[0]) in ("1", "1.0"); row = {"lo": lo, "hi": hi, "won": won}
                if hi >= int(v + 0.5): 
                    tok = json.loads(m["clobTokenIds"])[0]
                    for step in (3600, 10800):
                        row["p"] = [[t, p] for t, p, _ in prices(tok, j["from"] - 7200, j["to"] + 3600, step)]
                        if len(row["p"]) > 3: break
                out.append(row)
            out = {"unit": "F" if fahrenheit else "C", "volume": float(e.get("volume") or 0), "source": e["markets"][0].get("resolutionSource"), "ranges": out}
        json.dump(out, open(path + ".part", "w")); os.replace(path + ".part", path); return "ok" if out else "no event"
    except Exception as x: return "error " + str(x)[:80]
if __name__ == "__main__":
    os.makedirs("data/prices", exist_ok=True); jobs = json.load(open("data/market-days.json")); jobs.sort(key=lambda j: (j["day"][-1], j["icao"], j["day"])); t = time.time(); c = {}
    if len(sys.argv) > 1: jobs = jobs[: int(sys.argv[1])]
    with ThreadPoolExecutor(4) as p:
        for n, r in enumerate(p.map(one, jobs), 1):
            c[r] = c.get(r, 0) + 1
            if n % 100 == 0 or n == len(jobs): print(n, c, f"{time.time()-t:.0f}s", flush=True)
