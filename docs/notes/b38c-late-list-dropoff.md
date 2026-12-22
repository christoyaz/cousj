# b38c-late-list-dropoff

A to_campus trip whose passengers get off at listed drop-offs (`report_arrival` with a list of seats, no trip-level « Arrived ») arrived `not_measured`: no band, no late mark and no late figure on the seats, however late the car was (the "Held back" item of the geofence-arrival work; the app sends no list today, so this is an API-level gap that a driver's client can reach; the demo seed does not). The measurement now covers it, and the live session's end reason stays what design 03 §3.16 has it.

Notes as built:

- `private.evaluate_late` (migration `20261222180000_b38c_late_list_dropoff.sql`): when the trip arrived by the driver's tap and has no trip-level event, the call that arrived the trip (the latest per-seat `arrived` event of source `driver_tap`) stands in for the « Arrived » tap. Its `received_at` is the first event, its `client_event_id` picks the seats that get `late_by_s`, and the bands, the driver's one pending mark and the notices are part 1's. A seat the driver dropped off earlier on its own call keeps no figure (as before). A trip arrived by a passenger's tap or the auto-close stays `not_measured` (T-LATE-6, DL-12); from_campus trips stay unmeasured. A trip with a trip-level event behaves as before.
- Guard: a list whose seat events carry the `far`, `mocked` or `teleport` flag (set by `report_arrival` from the evidence) is a drop-off along the way, not the arrival, and leaves the trip unmeasured. The "latest call" is the latest per-seat event by id (the trip's row lock orders ids; `received_at` is only the start of the transaction). Design 03 §3.10 and 04 §6.3 are amended with an "as built" line, because they said only a trip-level « Arrived » measures.
- No trip-level event is written for a list, so `private.live_stop_reason` still gives `last_dropoff` for it, not `campus_reached` (03 §3.16); `57-late-marks.test.sql` section 8 pins it (the trip is `arrived:full:901` with the seat's figure and the driver's mark, no trip-level row is stored, the end reason is `last_dropoff`; a far list, a trip arrived by a passenger's tap and the latest-call choice each have a case).
- Known limit: with several passengers dropped off by separate lists, only the call that arrives the trip is measured, so an earlier call's seats get no figure. Not a regression, and the driver's one mark still follows the measured arrival.
- Proofs: `pnpm db:test` with section 8 red first (3 of 71 failed, then 2 of 78 for the far case; mocked, teleport and the device stamp were added after review) and green after (315 files, 14569 tests). Not proven: a device or a staging run of a list drop-off; the int suites ran only in CI.

## CHANGELOG

### Fixed

- B38c: a trip arrived by listed drop-offs is now measured against its promise (late status, the driver's mark, the seats' late figure) like one arrived by the « Arrived » tap; the sharing still ends as last_dropoff.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Cloud thread (Claude Sonnet): evaluate_late measures a trip arrived by list drop-offs, with its test. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                             | Recorded in full                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38c | Decided by Claude (technical, Opus review as second opinion): a list drop-off that arrives a to_campus trip is measured from that call's seat events (A = its effective_ts), unless its events carry the far, mocked or teleport flag; no trip-level event is stored, so the live end reason stays last_dropoff (03 §3.16). Design 03 §3.10 and 04 §6.3 are amended. | `supabase/migrations/20261222180000_b38c_late_list_dropoff.sql` |
