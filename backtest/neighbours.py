"""For every settling station: which METAR stations lie within 80 km? Saves data/neighbours.json"""
import gzip, json, math, re
S = {s["icaoId"]: s for s in json.load(gzip.open("data/stations.json.gz")) if s.get("icaoId") and "METAR" in (s.get("siteType") or [])}
def km(a, b):
    p, q = math.radians(a["lat"]), math.radians(b["lat"]); d = math.radians(b["lon"] - a["lon"])
    return 6371 * math.acos(min(1, math.sin(p) * math.sin(q) + math.cos(p) * math.cos(q) * math.cos(d)))
out = {}
for city, v in json.load(open("data/markets.json", encoding="utf8")).items():
    m = re.search(r"ids=(\w{4})", " ".join(v["src"]))
    if not m or m[1] not in S: print("skip", city, v["src"][:1], m and m[1]); continue
    a = S[m[1]]
    near = sorted((round(km(a, b)), i) for i, b in S.items() if i != m[1] and abs(b["lat"] - a["lat"]) < 1 and km(a, b) <= 80 and abs((b.get("elev") or 0) - (a.get("elev") or 0)) < 300)
    out[city] = {"icao": m[1], "near": near[:8], "vol": v["vol"], "lat": a["lat"], "lon": a["lon"]}
json.dump(out, open("data/neighbours.json", "w"))
for c, v in sorted(out.items(), key=lambda x: -len(x[1]["near"])): print(f"{c:16}{v['icao']} {len(v['near'])}  " + " ".join(f"{i}:{d}" for d, i in v["near"]))
print("cities with >=4 neighbours:", sum(len(v["near"]) >= 4 for v in out.values()), "of", len(out))
