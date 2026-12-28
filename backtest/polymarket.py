"""Read-only access to Polymarket's public market data: events by city and day, and price history per outcome."""
import gzip, json, time, urllib.error, urllib.request
from datetime import date
MONTH = "january february march april may june july august september october november december".split()
def get(url, tries=4):
    for k in range(tries):
        try:
            r = urllib.request.Request(url, headers={"User-Agent": "stationwatch/0.1", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(r, timeout=20) as f:
                b = f.read(); return json.loads(gzip.decompress(b) if f.headers.get("Content-Encoding") == "gzip" else b)
        except urllib.error.HTTPError as e:
            if e.code in (404, 400): return None
            time.sleep((8 if e.code == 429 else 2) * (k + 1))
        except OSError: time.sleep(2 * (k + 1))
    raise RuntimeError("no answer: " + url)
def event(city, day):
    """The event for one city and day. Older addresses have no year, so the end date is checked."""
    base = f"https://gamma-api.polymarket.com/events/slug/highest-temperature-in-{city.lower().replace(' ', '-')}-on-{MONTH[day.month - 1]}-{day.day}"
    for url in ((f"{base}-{day.year}", base) if day >= date(2025, 12, 1) else (base, f"{base}-{day.year}")):
        e = get(url)
        if e and e.get("markets") and e["endDate"][:10] == day.isoformat(): return e
    return None
def prices(token, start, end, step=600):
    r = get(f"https://data-api.polymarket.com/v2/prices-history?token_id={token}&start={start}&end={end}&bucket_seconds={step}&limit=500")
    return [[p["timestamp"], p["price"], p.get("resolution_seconds")] for p in (r or {}).get("data", [])]
