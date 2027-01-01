# StationWatch on Solana

A market that settles on one thermometer can ask StationWatch before it pays. Verdicts are written to the [Solana Attestation Service](https://attest.solana.com), so any program can read them without trusting a server.

**Status:** live on devnet, Solana's test network, since 29 December 2026. The example program is at [`9NA6…3Z4e`](https://explorer.solana.com/address/9NA6KCqCZoyHzE51NQqC4Qo9GkFXScVFZLWWNWTk3Z4e?cluster=devnet); a build from `program/` gives the same bytes. Verdicts of 26 to 28 December were written on the 29th, after those days had ended; each record's transaction shows when. Since then the scheduled job writes each new verdict by itself, minutes after it is final. Nothing here has been audited, and nothing runs on mainnet.

## The record

There is one record per station and local day. Its address follows from the station and the day alone, so nobody has to ask us where it is.

| Field | Offset | Type | Meaning |
|---|---|---|---|
| `day` | 0 | u32 | Local day, 20261206 |
| `status` | 4 | u8 | 1 normal, 2 unusual, 0 not enough neighbours reported |
| `final` | 5 | bool | False while the day is running |
| `unit` | 6 | u8 | `F` or `C` |
| `settles_at` | 7 | i16 | The day's high as the market rounds it |
| `settles_without` | 9 | i16 | The high without the suspicious reading |
| `reading_at` | 11 | i64 | When the suspicious reading was taken |
| `market_bps` | 19 | u16 | What the market gave that outcome an hour earlier, in 1/100 of a percent; 65535 if unknown |
| `data_hash` | 21 | bytes | SHA-256 of the readings used; they are public on the `data` branch |
| `station` | 57 | string | ICAO code |
| `rule` | 65 | string | Version of the rule |

A suspicious reading is recorded while the day still runs, with `final` false. An instant alert is recorded the same way, with `rule` set to `jump-1`. When the day ends, one transaction replaces it with the final verdict. The recorder never touches a final verdict again.

## Check a verdict yourself

    npm install
    node src/verify.js LFPB 2026-12-28

This reads the record from Solana and the readings from GitHub, compares the fingerprint and runs the rule again.

## The example market

`program/` holds money for one question, such as "will Chicago reach 62 °F on 6 December?", and settles it from the record:

| Verdict | What happens |
|---|---|
| Not final yet | Nothing, try again later |
| Normal | Pays at once |
| Unusual, but the answer is the same without that reading | Pays at once |
| Unusual, and that reading decides the answer | Holds the payout for the arbiter |
| Not enough neighbours | Holds the payout for the arbiter |
| No verdict before the deadline | The arbiter may decide |

On 6 December 2026 one faulty report from Chicago O'Hare said 68 °F on a day whose real high was about 50 °F. The test suite replays that day: the 62 °F market is held, while the 50 °F and 70 °F markets are paid.

To watch it happen on chain, run the replay. It needs a key with about 0.05 test SOL and uses a registry of its own, so the real one stays clean:

    PAUSE=1500 node src/demo.js <key file>

Our own run on devnet: [the verdict](https://explorer.solana.com/address/75LL2hRDVEyPJ47bESJKfU76vQUZAjG9b3DH9tU5bZvX?cluster=devnet), the market on [50 °F](https://explorer.solana.com/address/7YzAbjXSnP4fNGUebcKcEbSKuDy6DAutV1hhwYN6P41L?cluster=devnet) (paid), [62 °F](https://explorer.solana.com/address/C4rXxgXm9RQFrGz6nQ629DaNGRiQmTgwgmT2Q1vKqizB?cluster=devnet) (held) and [70 °F](https://explorer.solana.com/address/JyQbKftxhDwLknGNuBGy1CquojcDFnMrBnCAyYmLuo1?cluster=devnet) (paid).

## What you have to trust

* The readings come from the Aviation Weather Center. A verdict is only as good as the neighbours' data.
* StationWatch signs the records. Its key could sign a wrong verdict, or close a record. Both would be visible: every transaction stays public, and `verify.js` recomputes the verdict from the readings.
* The owner's key, which can replace the signing key, is kept apart from the scheduled job.

## Tests

The address and selection tests run anywhere. The rest needs a local node; without one they are skipped.

    node src/dump-sas.js sas.so
    solana-test-validator --reset --bpf-program 22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG sas.so
    cd program && cargo-build-sbf && solana program deploy target/deploy/payout_hold.so -u localhost
    PAYOUT_PROGRAM=<address> npm test
