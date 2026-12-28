# B72: Impact figures in the demo data

## CHANGELOG

### Added

- The demo data has Impact records for its past rides, money included, and a first step of USJ's totals.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B72  | Claude (Sonnet) added the Impact records to the demo seed, tests first |

## decisions-log

| Date            | Step  | Decision                                                                                                              | Where                       |
| --------------- | ----- | --------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Sun 27 Dec 2026 | B72-9 | Claude: the demo's past rides are priced with the price, rate and rules in force at the reset, since none are as old. | `tools/seed/seed-impact.ts` |
