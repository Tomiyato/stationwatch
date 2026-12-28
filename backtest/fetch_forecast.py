"""Download forecasts issued one day ahead for every trained station (Open-Meteo, CC BY 4.0). Paced for the free limits.
Usage: python fetch_forecast.py 2025|2026"""
import json, os, sys, time, urllib.request
os.chdir(os.path.dirname(os.path.abspath(__file__)))
year = sys.argv[1]
start, end = {"2025": ("2025-01-01", "2026-02-01"), "2026": ("2026-01-01", "2026-12-27")}[year]
VARS = ["temperature_2m", "shortwave_radiation", "wind_speed_10m", "wind_direction_10m", "cloud_cover"]
places = {v["icao"]: (v["lat"], v["lon"]) for v in json.load(open("data/neighbours.json")).values()}
places["LFPG"] = (49.0097, 2.5479)
want = [i for i in json.load(open("../src/models.json"))]
for icao in want:
    path = f"data/f{year[2:]}_{icao}.json"
    if os.path.exists(path): continue
    lat, lon = places[icao]
    url = (f"https://previous-runs-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&timeformat=unixtime&timezone=GMT&wind_speed_unit=ms"
           f"&start_date={start}&end_date={end}&hourly=" + ",".join(v + "_previous_day1" for v in VARS))
    for attempt in range(4):
        try:
            t = time.time(); h = json.load(urllib.request.urlopen(url, timeout=60))["hourly"]
            rows = list(zip(h["time"], *[h[v + "_previous_day1"] for v in VARS]))
            json.dump(rows, open(path + ".part", "w")); os.replace(path + ".part", path)
            print(icao, len(rows), "missing", sum(None in r for r in rows), f"{time.time()-t:.1f}s", flush=True); break
        except Exception as e: print(icao, "retry", e, flush=True); time.sleep(20)
    time.sleep(3)
