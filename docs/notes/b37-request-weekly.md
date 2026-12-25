# b37-request-weekly

"Every Monday" on the request sheet of a repeating trip (B37, S0-90, 05 M27).

## CHANGELOG

### Added

- B37: a passenger can ask for a weekly seat on a repeating trip.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the weekly switch of the request. |

## decisions-log

| Date            | Id         | Decision                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B37-SWITCH | The switch is offered where the server says which weekdays the driver makes the trip, names this trip's own weekday, sends scope weekly, and is off unless the search asked for every week. It landed after the renewal and the app's stop control, so no passenger gets a weekly seat that never repeats or that they cannot stop. | design 05 M27    |
