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
2. It is further above what the neighbours suggest than ordinary readings are at this station. This counts how the reading moved compared with the hours around it, and how high the day got compared with the neighbours' own highs. Both expectations come from small regressions per station, learned on 2025.
3. It moved at least 2 °C away from the plain middle value of the neighbours. Without this, sudden weather that every station feels could raise an alert.

Readings after the suspicious one count too, so an alert usually comes about an hour later. While the day is running the rule asks for a clearer signal, and the comparison of highs counts only from 15:00 local time. The verdict is final once the local day is over. There is no verdict with fewer than four neighbours reporting within 80 km, or without enough past readings to learn from.

## Accuracy

Learned on 2025, tested on 2026 at 16 stations (5,746 station-days) with simulated changes:

| Change to the day's high | One reading | Held for an hour | Slow warming over 3 hours |
|---|---|---|---|
| +4 °C | over 99% | over 99% | over 99% |
| +3 °C | over 99% | 99% | 97% |
| +2 °C | 89% | 90% | 79% |
| +1 °C | 58% | 61% | 43% |

On ordinary days it gives about 4 false final verdicts per station per year (median), at most 9. Counting alerts that appear during the day and are later withdrawn, about 6 days a year have an alert. Before the day ends it catches 83% of single readings raised by 2 °C.

What to keep in mind:

- The 2026 data was looked at more than once: each version was chosen on 2025, but with earlier 2026 results known. Single readings raised by 2 °C were caught 70% of the time by the first rule, 77% by `neighbours-2`, 80% by `neighbours-3` and 89% by `neighbours-4`. A test on a year never used is still to come.
- Miami and Denver played no part in choosing the rule. There it catches 87% at +2 °C, with about 6 false verdicts a year.
- It is weakest in Munich and Denver, 78% at +2 °C.
- `neighbours-3` had one threshold for finished and running days. On 2025 data that would have shown an alert on about 19 days a year. `neighbours-4` fixes this.
- Austin and Seattle are live but were not part of the 2026 test. Buenos Aires has too few usable days in 2025 and gets no verdict.
- Only two real cases are known, both in Paris. The rule flags both, but they were known when it was written.
- An alert is not proof of tampering.

We also tried a weather forecast issued a day ahead (Open-Meteo). On 2025 it added about 1 percentage point, because the neighbours already explain the weather, so it is not used. The experiment is in commit [`3311321`](https://github.com/Tomiyato/stationwatch/commit/3311321).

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
