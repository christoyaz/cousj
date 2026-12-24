# b37-weekly-cancel

B37 part 4 of 5 (the passenger's weekly seat): ending a weekly seat, reading it, and the weekly scope of the cancel.

## CHANGELOG

### Added

- B37: a passenger or the driver can end a standing weekly seat for free, read it with its next booked weeks, and cancel one booked week together with its weekly seat.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): part 4, test first (red: the three RPCs and the weekly scope missing). `end_series_booking`, `get_series_booking`, the weekly scope of `cancel_booking`, `remove_passenger` and `get_cancel_terms`, the api-client calls and parsers, the PT-BOPLA-03 sweep. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full                                         |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (coordinator's go, 24 Dec): the weekly cancel and removal end the seat that renewed the booking (`bookings.series_booking_id`) and refuse a booking with no live seat (`invalid_input`, rule `not_weekly`), instead of treating it as an occurrence cancel, so the app never ends a seat by accident; `end_series_booking` is idempotent (an ended seat answers with its first ending); `get_series_booking` lists the seat's own booked weeks by that link, at most 8; the driver is told `series_booking.ended` as well as the booking notice, as SB-4 and §4.6 both say. | `docs/design/03-domain-logic.md` §3.6 (as built, part 4) |
