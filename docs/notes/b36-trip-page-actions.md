# b36-trip-page-actions

The trip page reaches the trip day, and reads the trip again when a cancel is refused as out of date (B36).

## CHANGELOG

### Fixed

- B36: the trip page offers Open trip day from 60 minutes before the departure to the driver and a booked passenger,
  and reads the trip again when Cancel trip or Cancel my seat is refused because the trip moved on.

## AI-USAGE

| Date            | Step | What was done                                                                                          |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): fixed two trip page faults (S6, S7) of a second deep check, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude: M26's Trip day action is a row of the sheet (S0-110, the other actions are rows), labelled "Open trip day" as on Home, on Home's rule (from T-60 while the seat or trip is live). | This note        |
