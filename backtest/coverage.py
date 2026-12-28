"""How complete is each downloaded file, compared with 2025? Counts only, no temperatures are looked at.
Usage: python coverage.py 24"""
import csv, collections, glob, json, os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__))); yy = sys.argv[1]; short = lambda s: s[1:] if len(s) == 4 and s[0] == "K" else s
for icao, m in json.load(open("../src/models.json")).items():
    f = f"data/h{yy}_{icao}.csv"
    if not os.path.exists(f): print(icao, "no file"); continue
    hours = collections.defaultdict(set); days = set()
    for r in csv.reader(open(f)):
        if r[0] == "station" or len(r) < 3 or not r[2]: continue
        hours[r[0]].add(r[1][:13]); days.add(r[1][:10])
    per = [100 * len(hours[short(s)]) / 8784 for s in [icao, *m["neighbours"]]]
    print(f"{icao} own {per[0]:.0f}% of hours, neighbours with over 60%: {sum(p > 60 for p in per[1:])} of {len(per) - 1}, months {len({d[:7] for d in days if d.startswith('20' + yy)})}")
