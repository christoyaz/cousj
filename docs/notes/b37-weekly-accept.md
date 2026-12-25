# b37-weekly-accept

B37 part 8d-1 (the passenger's weekly seat): the standing seat the driver's accept makes.

## CHANGELOG

### Added

- B37: when a driver accepts a weekly seat request, the accept makes the passenger's standing weekly seat beside the first booking. Nothing can ask for a weekly seat yet, so no member sees a change.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): weekly scope in accept_ride_request, private.create_series_booking, weekly_weekday. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | The student agreed on 24 Dec 2026 (08:10Z, through the PC manager) that a weekly request may store the weekday (`ride_requests.weekly_weekday`, 1 to 7, the occurrence's Beirut weekday, derived by the server). Decided by Claude: a request whose series ended, paused, whose trip left it or whose occurrence moved to another weekday than asked is refused at the accept (`invalid_state`) and stays pending, never turned into an occurrence-only seat. The accept takes the series lock first, FOR NO KEY UPDATE (03 §1.8). A standing seat of the caller on that series and weekday is `booking_conflict`. | `docs/design/03-domain-logic.md` §3.6 (as built, part 8d) |
