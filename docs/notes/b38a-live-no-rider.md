# b38a-live-no-rider

Live location review: a trip from a campus stops sharing once no passenger is left (design 08 L-5).

Functions re-created by `20261225345000_b38a_live_no_rider.sql`, each from the newest text on `main`:

| Function                    | Copied from      | Own change                                                                |
| --------------------------- | ---------------- | ------------------------------------------------------------------------- |
| `private.notify_live_ended` | `20261220230000` | From a campus, `live.restart` is sent only while a live seat is left      |
| `public.start_live_session` | `20261225344600` | From a campus with no live seat: `invalid_state`, rule `nothing_to_share` |

## CHANGELOG

### Fixed

- B38a: on a trip from a campus, the driver's position is no longer shared after the last passenger leaves the trip.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38a | Cloud thread (Claude Sonnet): review of live location, failing test first, then the fix. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                               | Record                         |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| Thu 24 Dec 2026 | B38a | Decided by Claude (privacy; 08 L-5): from a campus, sharing ends once no seat is live: no restart, and `start_live_session` refuses (`nothing_to_share`). To a campus it goes on to the campus, where the arrival detector runs and nobody can listen.                                                                                                                                                                                                 | 03 §3.16; 83-live-no-seat      |
| Fri 25 Dec 2026 | B38a | Decided by Claude (review of the above): the refusal's rule is the neutral `nothing_to_share`, so the API names no reason (a listed seat beside it can still suggest a block or a suspension); from a campus with no live seat the trip day no longer offers to share again (to a campus unchanged); 08 L-5, L-6 and 04 §5.2 now say what 03 §3.16 says. A blocked passenger's seat still reads as live to the driver's app, so the offer stays there. | 03 §3.16; 08 L-5, L-6; 04 §5.2 |
