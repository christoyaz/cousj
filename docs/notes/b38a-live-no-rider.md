# b38a-live-no-rider

Live location review: a trip from a campus stops sharing once no passenger is left (design 08 L-5).

## CHANGELOG

### Fixed

- B38a: on a trip from a campus, the driver's position is no longer shared after the last passenger leaves the trip.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38a | Cloud thread (Claude Sonnet): review of live location, failing test first, then the fix. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                            | Record                    |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Thu 24 Dec 2026 | B38a | Decided by Claude (privacy; 08 L-5): from a campus, sharing ends once no seat is live: no restart, and `start_live_session` refuses (`no_rider_left`). To a campus it goes on to the campus, where the arrival detector runs and nobody can listen. | 03 §3.16; 83-live-no-seat |
