# b37-weekly-request

B37 part 2 of 5 (the passenger's weekly seat): ask for a weekly seat, the standing seat the accept makes, and deletion ending standing seats.

## CHANGELOG

### Added

- B37: a passenger can ask for a seat every week on a repeating trip, and the driver's accept makes the standing weekly seat beside the first booking. Deleting a member ends their standing seats, and a deleted driver's series ends the passengers' standing seats, with an in-app notice to the other side.

## AI-USAGE

| Date            | Step | What was done                                                                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B37  | Cloud thread (Claude Sonnet): weekly scope in create_ride_request and accept_ride_request, create_series_booking, deletion_effects. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Wed 23 Dec 2026 | B37 | Decided by Claude (coordinator's go, 23 Dec): a weekly request is taken on an occurrence of an active, undetached series only, and a weekly request whose series ended, paused or whose trip left it since is refused at the accept (invalid_state), never turned into an occurrence-only seat, so the passenger never gets less than they asked for without knowing. The accept takes the series lock first, FOR NO KEY UPDATE, as the shared lock order says. Standing seats of a deleted member end in deletion_effects before the seats (series_bookings before bookings, 03 §1.8), with the other side told in-app. The other occurrences of the weekday that are already materialised, and the renewal, are part 3; until it lands a standing seat covers its first occurrence only. | supabase/migrations/20261223000000_b37_weekly_request.sql |
