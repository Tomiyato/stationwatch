"""Which stations settle Polymarket's daily-temperature markets? Saves data/markets.json"""
import gzip, json, re, urllib.request, urllib.parse
from collections import defaultdict
def get(u):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 research-script", "Accept-Encoding": "gzip"}), timeout=15)
    b = r.read()
    return json.loads(gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b)
ev, cur = [], None
for _ in range(8):
    q = {"tag_slug": "weather", "closed": "false", "limit": 100}
    if cur: q["after_cursor"] = cur
    r = get("https://gamma-api.polymarket.com/events/keyset?" + urllib.parse.urlencode(q))
    ev += r["events"]; cur = r.get("next_cursor")
    if not cur or not r["events"]: break
c = defaultdict(lambda: {"n": 0, "vol": 0.0, "src": set(), "txt": ""})
for e in ev:
    m = re.match(r"(Highest|Lowest) temperature in (.+?) on", e["title"])
    if not m: continue
    x = c[m[2]]; x["n"] += 1; x["vol"] += float(e.get("volume") or 0)
    x["src"].add(e.get("resolutionSource") or (e["markets"][0].get("resolutionSource") if e.get("markets") else "") or "")
    x["txt"] = e.get("description", "")[:260]
out = {k: {**v, "src": sorted(v["src"])} for k, v in c.items()}
json.dump(out, open("data/markets.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
print("events", len(ev), "cities", len(out))
for k, v in sorted(out.items(), key=lambda x: -x[1]["vol"]): print(f"{k:18} {v['n']:2} ${v['vol']:>10,.0f} {' '.join(v['src'])[-70:]}")
