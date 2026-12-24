# b37-weekly-request

B37 part 8d (the passenger's weekly seat): ask for a weekly seat, and the standing seat the driver's accept makes.

## CHANGELOG

### Added

- B37: a passenger can ask for a seat every week on a repeating trip, and the driver's accept makes the standing weekly seat beside the first booking. A weekly ask for a day the series does not run is refused. The member's data export names the weekday the request asked for.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): weekly scope in create_ride_request and accept_ride_request, private.create_series_booking, weekly_weekday, export. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                                          |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | The student agreed on 24 Dec 2026 (08:10Z, through the PC manager) that a weekly request may store the weekday (`ride_requests.weekly_weekday`, 1 to 7, the occurrence's Beirut weekday, derived by the server; the member's export names it). Decided by Claude: a weekly request is taken on an occurrence of an active, undetached series on a weekday the series runs (a driver moving an occurrence to another day leaves it undetached, so the weekday is checked at the ask too, `invalid_input` scope `not_available`); a request whose series ended, paused, whose trip left it or whose occurrence moved to another weekday than asked is refused at the accept (`invalid_state`) and stays pending, never turned into an occurrence-only seat. The accept takes the series lock first, FOR NO KEY UPDATE (03 §1.8). A standing seat of the caller on that series and weekday is `booking_conflict`. | `docs/design/03-domain-logic.md` §3.6 (as built, part 8d) |
