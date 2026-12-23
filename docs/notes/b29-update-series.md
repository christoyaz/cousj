# b29-update-series

The server side of "Every Monday" on a repeating trip's edit (B29, design 03 §4.2, DS-06).

## CHANGELOG

### Added

- B29: a driver can change the times, seats and note a repeating trip makes from now on.

## AI-USAGE

| Date            | Step | What was done                                              |
| --------------- | ---- | ---------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the update_trip_series call. |

## decisions-log

| Date            | Id         | Decision                                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B29-UPDATE | As built, update_trip_series changes only the template's times, seats and note. Dates already made keep theirs and are edited one at a time with update_trip, whose route quote and passenger notices are per trip. The pin and the days wait. No consent check: making the dates still needs one. | design 03 §4.2   |
