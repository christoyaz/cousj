# b37-weekly-request

B37 part 8d-2 (the passenger's weekly seat): asking for a weekly seat.

## CHANGELOG

### Added

- B37: a passenger can ask for a seat every week on a repeating trip, and the driver's accept makes the standing weekly seat beside the first booking. A weekly ask for a day the series does not run is refused. The member's data export names the weekday the request asked for.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): weekly scope in create_ride_request, the weekday stored and exported, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Recorded in full                                            |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (the student agreed on 24 Dec 2026 that a weekly request stores the weekday): a weekly request is taken on an occurrence of an active, undetached series on a weekday the series runs (a driver moving an occurrence to another day leaves it undetached, so the weekday is checked at the ask too, `invalid_input` scope `not_available`), and refused when the caller already holds a live or paused standing seat of that series on that weekday (`booking_conflict`). The weekday is the occurrence's Beirut weekday, derived by the server; the member's export names it. This part lands after the accept (8d-1), so a weekly request never exists before the accept can make its seat. | `docs/design/03-domain-logic.md` §3.6 (as built, part 8d-2) |
