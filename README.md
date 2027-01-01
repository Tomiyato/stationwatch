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

Readings after the suspicious one count too, so this rule's alert comes with the next report, half an hour to an hour later. Extreme jumps are flagged sooner, see [Instant alerts](#instant-alerts). While the day is running the rule asks for a clearer signal, and the comparison of highs counts only from 15:00 local time. The verdict is final once the local day is over. There is no verdict with fewer than four neighbours reporting within 80 km, or without enough past readings to learn from.

## Accuracy

Learned on 2025, tested on 2026 at 16 stations (5,750 station-days) with simulated changes:

| Change to the day's high | One reading | Held for an hour | Slow warming over 3 hours |
|---|---|---|---|
| +4 °C | over 99% | over 99% | over 99% |
| +3 °C | over 99% | over 99% | 97% |
| +2 °C | 89% | 90% | 80% |
| +1 °C | 58% | 61% | 43% |

**Checked once on 2024.** No version of the rule had seen that year. The rule, the test script and the goal were [committed](https://github.com/Tomiyato/stationwatch/commit/5d18c38a36997fe31236357b50808292d5fbab07) before the results were known, and nothing was adjusted afterwards:

| | 2026, 16 stations | 2024, 15 stations |
|---|---|---|
| One reading +2 °C (goal: at least 85%) | 89% | 88% |
| One reading +1 °C | 58% | 57% |
| Slow warming +2 °C | 80% | 79% |
| False verdicts per station per year, median (goal: at most 4) | 4.1 | 4.0 |
| False verdicts per station per year, worst station | 9 | 12, San Francisco |

Miami, Denver, Austin and Seattle played no part in choosing the rule. On those four alone, 2024 gives 90% at +2 °C and 3.5 false verdicts a year. Austin and Seattle are not in the table because they were not in the 2026 test.

Amsterdam is missing from 2024 because too few of its neighbours reported that year. After the run the script was changed only to leave out a station without data from the averages.

In 2026, on ordinary days it gives about 4 false final verdicts per station per year (median), at most 9. Counting alerts that appear during the day and are later withdrawn, about 6 days a year have an alert. Before the day ends it catches 84% of single readings raised by 2 °C.

Every false verdict of both years is on the [accuracy page](https://tomiyato.github.io/stationwatch/accuracy.html) with the readings of that day.

What to keep in mind:

- The 2026 data was looked at more than once: each version was chosen on 2025, but with earlier 2026 results known. Single readings raised by 2 °C were caught 70% of the time by the first rule, 77% by `neighbours-2`, 80% by `neighbours-3` and 89% by `neighbours-4`. That is why the 2024 check matters.
- Miami and Denver played no part in choosing the rule. There it catches 87% at +2 °C, with about 6 false verdicts a year.
- It is weakest in Munich and Denver in 2026, 78% at +2 °C, and in Munich and San Francisco in 2024, 77% and 79%.
- `neighbours-3` had one threshold for finished and running days. On 2025 data that would have shown an alert on about 19 days a year. `neighbours-4` fixes this.
- Austin and Seattle are live but were not part of the 2026 test. Buenos Aires has too few usable days in 2025 and gets no verdict.
- Four real cases are known. Both Paris days were known when the rule was written. The rule itself found the other two: Chicago on 6 December 2026 (see below) and New York LaGuardia on 30 June 2024. There, during a thunderstorm, `KLGA 302051Z COR` gave 25 °C in the body and 38.3 °C in the precise group (`T03830206`), while the neighbours read about 24 °C. We count LaGuardia among the false verdicts above, so the count is slightly too high.
- Until 28 December the 2026 archive for Amsterdam and Dallas held only part of the reports. The table uses the complete archive; no figure moved by more than 1 point.
- An alert is not proof of tampering.

We also tried a weather forecast issued a day ahead (Open-Meteo). On 2025 it added about 1 percentage point, because the neighbours already explain the weather, so it is not used. The experiment is in commit [`3311321`](https://github.com/Tomiyato/stationwatch/commit/3311321).

## Instant alerts

`src/jump.js` (rule `jump-1`) looks at the newest reading as soon as it arrives. It raises an alert when that reading set a new high for the day and rose further than every one of its neighbours did, by more than the station's limit (2.5 to 4.5 °C). The rise is measured against the previous reading and against the last three hours; the smaller of the two counts. The next report confirms the alert through the main rule, or it is withdrawn. Final verdicts never depend on it.

The limits come from 2025 only. Rule, test and goal were [committed](https://github.com/Tomiyato/stationwatch/commit/ec04aa0) before it ran on the other years, and nothing was adjusted afterwards:

| | 2026, 16 stations | 2024, 17 stations |
|---|---|---|
| One reading +4 °C (goal: at least 80%) | 83% | 84% |
| One reading +3 °C | 68% | 68% |
| One reading +2 °C | 45% | 45% |
| Days with an instant alert per station per year, real cases included (goal: at most 1.5) | 1.1 | 1.4 |
| Worst station | 7, San Francisco | 5, New York |

- Both years had been used for the main rule before, so the known real cases were known too. The limits were not fitted to them.
- In the four known real cases the instant alert comes with the wrong report itself: 30 minutes earlier in Paris, an hour earlier in Chicago and New York.
- In San Francisco the sea breeze can hold the airport cool while the towns around it are warm. When it stops, the airport catches up in one step, and that looks like a jump.
- The archive includes special reports, which the live page skips. Every alert of the test is listed in `backtest/results-jump.txt`.
- Reports reach the weather service 2 to 8 minutes after the reading, and the page updates about every 11 minutes. Expect an instant alert within about 20 minutes of the reading.

Each alert is written down with the time it was first raised, in `alerts.jsonl` on the `data` branch, including alerts that were withdrawn later.

## What the market expected

When a reading is unusual, StationWatch looks up the Polymarket prices from an hour earlier and adds up the chance given to that reading's range and everything above it. Below 5%, the alert is marked as unlikely to the market.

| Alerts | False per station per year | Single readings +2 °C | Slow warming +2 °C |
|---|---|---|---|
| Every alert, July to September 2026 | 8.9 | 91% | 77% |
| Marked, July to September 2026 | 1.7 | 74% | 64% |
| Every alert, October to December 2026 | 2.3 | 88% | 79% |
| Marked, October to December 2026 | 0.6 | 79% | 73% |

- The mark was designed on July to September and checked on October to December, at 15 stations. Prices from 2025 are too sparse to use (one point every 12 hours).
- The counts are small: 8 alerts in the checking months, 2 of them marked. Both were single readings that jumped and dropped straight back: Chicago on 6 December (see below) and Miami on 15 December, 28 °C in a special report four minutes before 23.3 °C. The live page skips special reports.
- An outcome nobody traded has no price. Then the chance is what the priced ranges below leave over.
- The mark never changes the verdict about the sensor. Otherwise a raised reading could be hidden by buying the outcome first.
- Mixing the price into the score itself added at most 5 points to any figure, so it is not done.
- For 1 °C the mark helps less: the market often finds such an outcome plausible.
- In 949 of 962 city-days our daily high matched the market's result. The differences we examined come from special reports, which the market does not count, and from the Chicago fault.

### Chicago, 6 December 2026

At 15:51 UTC O'Hare reported `10/09 A5959 ... T02000089`: 10 °C in the body, 20.0 °C in the group that settles the market, and an impossible pressure. Reports before and after said 10 °C, and so did the neighbours. The price of "62 °F or higher" was 0.05% before, 99.5% at 16:30 and 1.4% at 17:10. The market settled on 50-51 °F. The rule scores this day 57 against a threshold of 10. The main rule alone would have raised the alert with the next routine report at 16:51, after the price had already moved. The instant alert, added in January 2027, would have come with the 15:51 report.

## Use it from another program

| Address | What it holds |
|---|---|
| [`api/v1/latest.json`](https://tomiyato.github.io/stationwatch/api/v1/latest.json) | Today's and yesterday's verdict for every station |
| [`api/v1/verdicts.json`](https://tomiyato.github.io/stationwatch/api/v1/verdicts.json) | Final verdicts of the last 30 days |
| [`alerts.xml`](https://tomiyato.github.io/stationwatch/alerts.xml) | A feed with one entry per alert, updated when the day is final |

No key is needed. Programs on Solana read the records described in [`chain/`](chain/README.md) instead.

## Files

| Path | What it is |
|---|---|
| `src/rule.js` | The rule |
| `src/jump.js` | The instant alert for extreme jumps |
| `src/market.js` | What the market expected before an unusual reading |
| `src/models.json` | What the rule learned about each station |
| `src/detector.js` | The first rule, kept for comparison |
| `src/collect.js` | Fetches METARs, judges every city, records finished days |
| `src/publish.js` | Writes the API and the alert feed |
| `chain/` | Records verdicts on Solana; example market that holds disputed payouts |
| `web/` | The page |
| `backtest/` | The study behind the accuracy table |
| `.github/workflows/update.yml` | Refreshes the page about every 11 minutes; each run starts the next |

Finished days are recorded on the [`data` branch](https://github.com/Tomiyato/stationwatch/tree/data): `verdicts.jsonl` has one line per station and day with a hash of the readings used, and `evidence/` has the readings themselves, from 3 hours before the day to the first reading after it.

Observations: Aviation Weather Center. Prices: Polymarket public data. Backtest archive: Iowa Environmental Mesonet.
