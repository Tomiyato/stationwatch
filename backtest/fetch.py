"""Print one curl config per test city: 2026 METAR temperatures, city station + neighbours, routine and half-hourly reports."""
import json, os
N = json.load(open("data/neighbours.json"))
CITIES = ["London","Seoul (Incheon)","Tokyo","Amsterdam","NYC","Dallas","Miami","Houston","Los Angeles","Chicago","San Francisco","Munich","Milan","Toronto","Atlanta","Denver"]
for c in CITIES:
    i = N[c]["icao"]; f = f"data/c_{i}.csv"
    if os.path.exists(f) and os.path.getsize(f) > 500000: continue
    q = "&".join("station=" + (s[1:] if s[0] == "K" else s) for s in [i] + [n for _, n in N[c]["near"]])
    print(f, "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + q + "&data=tmpc&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3&report_type=4&year1=2026&month1=1&day1=1&year2=2026&month2=12&day2=27")
