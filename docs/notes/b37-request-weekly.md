# b37-request-weekly

"Every Monday" on the request sheet of a repeating trip (B37, S0-90, 05 M27).

## CHANGELOG

### Added

- B37: a passenger can ask for a weekly seat on a repeating trip, and the driver sees that it is weekly.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the weekly switch of the request. |

## decisions-log

| Date            | Id         | Decision                                                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B37-SWITCH | The switch is offered where the server says which weekdays the driver makes the trip, is off by default, names this trip's own weekday and sends scope weekly. It lands after the database parts that renew a weekly seat and let the passenger stop it (B37 parts 3 and 4) and the app's stop control. The driver's request page says a request is weekly. | design 05 M27    |
