"""Download one year of observations for every trained station and the neighbours it was trained on, in half-year parts.
Usage: python fetch_year.py 2024  ->  data/h24_<ICAO>.csv   (Iowa Environmental Mesonet; one request at a time)"""
import json, os, sys, time, urllib.request
os.chdir(os.path.dirname(os.path.abspath(__file__)))
year = int(sys.argv[1]); short = lambda s: s[1:] if len(s) == 4 and s[0] == "K" else s
for icao, m in json.load(open("../src/models.json")).items():
    out = f"data/h{year % 100}_{icao}.csv"
    if os.path.exists(out): continue
    rows = []; head = None
    for a, b in ((f"{year}-1-1", f"{year}-7-1"), (f"{year}-7-1", f"{year + 1}-1-3")):
        (y1, m1, d1), (y2, m2, d2) = a.split("-"), b.split("-")
        url = ("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + "&".join("station=" + short(s) for s in [icao, *m["neighbours"]]) +
               f"&data=tmpc&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4&year1={y1}&month1={m1}&day1={d1}&year2={y2}&month2={m2}&day2={d2}")
        for k in range(8):
            try:
                t = time.time(); text = urllib.request.urlopen(url, timeout=90).read().decode()
                if text.startswith("station,") and len(text) > 200000: break
                raise ValueError("short answer: " + text[:60])
            except Exception as e: print(icao, a, "retry", str(e)[:80], flush=True); time.sleep(15)
        else: sys.exit("gave up on " + icao)
        L = text.splitlines(); head = L[0]; rows += L[1:]; print(icao, a, len(L), f"{time.time()-t:.0f}s", flush=True); time.sleep(3)
    open(out, "w", newline="\n").write("\n".join([head, *dict.fromkeys(rows)]) + "\n")
print("done")
