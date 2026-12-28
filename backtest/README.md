# Backtest

Python scripts behind the accuracy table. Python 3.12, standard library only (Windows also needs `pip install tzdata`). Run them from this folder.

1. `stations.py` lists the stations that settle open temperature markets.
2. Download https://aviationweather.gov/data/cache/stations.cache.json.gz to `data/stations.json.gz`, then run `neighbours.py`.
3. `fetch.py` prints one download address per city. Fetch them slowly: the archive limits frequent requests.
4. `cities.py` runs the rule and the simulated changes, and writes `data/results.json`.

`detect.py`, `decisive.py` and `market.py` are the first study of the two Paris days. The first version of the rule, tuned on 2025 only, missed 6 April. `decisive.py` holds the corrected rule.

The downloaded observations are not in the repository. `npm run parity` checks that the JavaScript rule gives the same alarms as `cities.py`.
