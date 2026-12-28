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

A reading is unusual when all three are true:

1. It alone set the day's high, the number the market settles on.
2. It sits further above what the neighbours suggest than ordinary readings do at this station. The expected value comes from a small regression per station, learned on 2025.
3. It moved at least 2 °C away from the plain middle value of the neighbours. Without this, sudden weather that every station feels could raise an alert.

Readings after the suspicious one count too, so an alert comes with the next report, usually within an hour, and the verdict is final once the local day is over. There is no verdict with fewer than four neighbours reporting within 80 km.

## Accuracy

Learned on 2025, tested on 2026 at 16 stations with simulated changes:

| Change to the day's high | One reading | Held for an hour | Slow warming over 3 hours |
|---|---|---|---|
| +4 °C | over 99% | 99% | 96% |
| +3 °C | 97% | 95% | 85% |
| +2 °C | 80% | 80% | 64% |
| +1 °C | 57% | 57% | 39% |

On ordinary days it raises about 4 alerts per station per year (median), at most 9. The first rule had the same median and up to 23, and caught 70% of single readings raised by 2 °C.

What to keep in mind:

- Miami and Denver played no part in choosing the rule. There it caught 68% of single readings raised by 2 °C, less than the first rule (72%), with 2 alerts a year instead of 9.
- The 2026 data was looked at more than once. Version `neighbours-2` was chosen on 2025 and run on 2026 (77% at +2 °C). The third condition was then added using 2025 data, and one threshold bug was fixed. The table shows the result after that.
- Austin, Seattle and Buenos Aires are live but were not part of the 2026 test.
- Only two real cases are known, both in Paris. The rule flags both, but they were known when it was written.
- An alert is not proof of tampering.

## Files

| Path | What it is |
|---|---|
| `src/rule.js` | The rule |
| `src/models.json` | What the rule learned about each station |
| `src/detector.js` | The first rule, kept for comparison |
| `src/collect.js` | Fetches METARs, judges every city, records finished days |
| `web/` | The page |
| `backtest/` | The study behind the accuracy table |
| `.github/workflows/update.yml` | Refreshes the page about every 15 minutes |

Finished days are recorded on the [`data` branch](https://github.com/Tomiyato/stationwatch/tree/data): `verdicts.jsonl` has one line per station and day with a hash of the readings used, and `evidence/` has the readings themselves, from 3 hours before the day to the first reading after it.

Observations: Aviation Weather Center. Backtest archive: Iowa Environmental Mesonet.
