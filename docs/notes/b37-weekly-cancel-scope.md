# b37-weekly-cancel-scope

B37 part 4b (the passenger's weekly seat): the weekly scope of the cancels, and the client calls for ending and reading a seat.

## CHANGELOG

### Added

- B37: cancelling one booked week can also end its weekly seat (`cancel_booking` and `remove_passenger` with the scope `weekly`), and `get_cancel_terms` names the seat a weekly cancel would end. The app's typed calls and parsers for ending, reading and weekly-cancelling a seat. Nothing in the app makes a standing seat yet.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the weekly scope of cancel_booking, remove_passenger and get_cancel_terms, test first; the api-client calls and schemas parsers. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Recorded in full                                          |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (coordinator's go, 24 Dec): the weekly cancel and removal end the seat that renewed the booking (`bookings.series_booking_id`) and refuse a booking with no live seat (`invalid_input`, rule `not_weekly`), instead of treating it as an occurrence cancel, so the app never ends a seat by accident; the driver is told `series_booking.ended` as well as the booking notice, as SB-4 and §4.6 both say. A shared helper that `cancel_trip` also uses is left as it was: the three weekly-aware calls use a new `private.check_booking_cancel_scope`, which also refuses a null scope (the old helper refused it, a plain `not in` would not). | `docs/design/03-domain-logic.md` §3.6 (as built, part 4b) |
