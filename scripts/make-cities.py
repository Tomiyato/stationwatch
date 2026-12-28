"""Build src/cities.json: settling station + up to 14 METAR stations within 80 km. Run from stationwatch/."""
import gzip, json, math, re
D = "backtest/data/"
S = {s["icaoId"]: s for s in json.load(gzip.open(D + "stations.json.gz")) if s.get("icaoId") and "METAR" in (s.get("siteType") or [])}
def nice(n): return re.sub(r"Le Bourge\b","Le Bourget",re.sub(r"\bArpt\b","Airport",re.sub(r"\bFld\b","Field",re.sub(r"\bIntl\b","International",n))))
def km(a, b):
    p, q = math.radians(a["lat"]), math.radians(b["lat"]); d = math.radians(b["lon"] - a["lon"])
    return 6371 * math.acos(min(1, math.sin(p) * math.sin(q) + math.cos(p) * math.cos(q) * math.cos(d)))
out = []
for city, v in json.load(open(D + "markets.json", encoding="utf8")).items():
    m = re.search(r"ids=(\w{4})", " ".join(v["src"]))
    if not m: continue
    a = S[m[1]]
    near = sorted((round(km(a, b)), i) for i, b in S.items() if i != m[1] and km(a, b) <= 80 and abs((b.get("elev") or 0) - (a.get("elev") or 0)) < 300)
    out.append({"city": city.replace(" (Incheon)", ""), "tzKey": city, "icao": m[1], "station": nice(a["site"]), "neighbours": [{"icao": i, "km": d, "name": nice(S[i]["site"])} for d, i in near[:14]]})
json.dump(out, open("src/cities.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print(len(out), "cities,", sum(len(c["neighbours"]) >= 4 for c in out), "with 4+ listed neighbours,", len({x for c in out for x in [c["icao"]] + [n["icao"] for n in c["neighbours"]]}), "stations")
