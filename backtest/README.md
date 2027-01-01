# Backtest

## Current rule (JavaScript)

Needs the downloaded observations in `data/`: `y25_<ICAO>.csv` for 2025, `c_<ICAO>.csv` for 2026.

- `explore.js`, `explore2.js`: compare candidate rules on 2025.
- `shared.js`: check on 2025 that weather every station feels does not raise alerts.
- `train.js`: learn from 2025 and write `src/models.json`.
- `final.js`: the 2026 test behind the accuracy table.
- `fetch_year.py`, `coverage.py`, `holdout.js`: download one more year, count how complete it is, and run the finished rule on it. The 2024 output, with every alert, is in `results-2024.txt`.
- `jump-explore.js`, `jump.js`, `first-alert.js`: compare ways to measure a jump on 2025, learn the limits of the instant alert and test it on 2024 and 2026, and replay the known real cases. Output in `results-jump.txt`.
- `report.js`: write the data behind the accuracy page, `web/data/accuracy.json` and `accuracy-days.json`. Its totals equal those of `holdout.js`.
- `market-days.js`, `fetch_prices.py`, `market.js`: list the city-days, download their prices, and measure what the market's expectation adds.

The forecast experiment and the study of alerts during running days are in commit `3311321` (`explore3.js`, `midday.js`, `fetch_forecast.py`).

## First rule (Python)

Python 3.12, standard library only (Windows also needs `pip install tzdata`). Run them from this folder.

1. `stations.py` lists the stations that settle open temperature markets.
2. Download https://aviationweather.gov/data/cache/stations.cache.json.gz to `data/stations.json.gz`, then run `neighbours.py`.
3. `fetch.py` prints one download address per city. Fetch them slowly: the archive limits frequent requests.
4. `cities.py` runs the rule and the simulated changes, and writes `data/results.json`.

`detect.py`, `decisive.py` and `market.py` are the first study of the two Paris days. The first version of the rule, tuned on 2025 only, missed 6 April. `decisive.py` holds the corrected rule.

The downloaded observations are not in the repository. `npm run parity` checks that the JavaScript rule gives the same alarms as `cities.py`.
