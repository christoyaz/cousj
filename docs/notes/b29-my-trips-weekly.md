# b29-my-trips-weekly

"Every Monday" on a driver's repeating trip in My trips (B29, S0-106).

## CHANGELOG

### Fixed

- B29: My trips marks a driver's repeating trip with its weekly line.

## AI-USAGE

| Date            | Step | What was done                                                       |
| --------------- | ---- | ------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the weekly flag of the driver's rows. |

## decisions-log

| Date            | Id         | Decision                                                                                                                                                                                                | Recorded in full |
| --------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B29-WEEKLY | list_my_trips marks only the driver's row, while the series is active, the day was not edited on its own and the trip is not completed, cancelled or lapsed. A passenger's seat is one day's until B37. | design 05 M12    |
