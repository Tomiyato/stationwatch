# StationWatch

**Live page: https://tomiyato.github.io/stationwatch/**

Daily temperature markets pay out on a single weather station. StationWatch compares that station with its neighbours and says when a reading looks wrong.

In April 2026 the thermometer at Paris Charles de Gaulle jumped to 22 °C for one reading while six nearby stations read about 16 °C. The market paid out on 22 °C. Météo-France later filed a complaint about tampering.

## Run it

Needs Node.js 22 or newer. There is nothing to install.

    npm start        # http://localhost:4173, refreshes every 10 minutes
    npm test

The first start downloads two days of observations and can take a minute or two.

## The rule

A reading is unusual when both are true:

1. The station moved 3 °C or more away from the middle value of its neighbours, compared with the previous 3 hours.
2. That reading alone set the day's high, the number the market settles on.

There is no verdict with fewer than four neighbours reporting within 80 km. The page then says "Not enough data".

## Accuracy

The rule was adjusted on two real Paris cases and then run unchanged on 12 other cities (4,141 city-days in 2026) with simulated changes:

| Change to the day's high | Sudden spike | Slow warming over 3 hours |
|---|---|---|
| +4 °C | 99% | 82% |
| +3 °C | 92% | 62% |
| +2 °C | 69% | not tested |
| +1 °C | 49% | not tested |

It raises about 4 alerts per city per year on ordinary days (median), and 23 in San Francisco. An alert is not proof of tampering.

## Files

| Path | What it is |
|---|---|
| `src/detector.js` | The rule |
| `src/collect.js` | Fetches METARs, judges every city, records finished days |
| `web/` | The page |
| `backtest/` | The Python study behind the accuracy table |
| `.github/workflows/update.yml` | Refreshes the page about every 15 minutes |

Finished days are recorded on the [`data` branch](https://github.com/Tomiyato/stationwatch/tree/data): `verdicts.jsonl` has one line per station and day with a hash of the readings used, and `evidence/` has the readings themselves.

Observations: Aviation Weather Center. Backtest archive: Iowa Environmental Mesonet.
