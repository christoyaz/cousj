# b38-home-status-line

DS-07, part 2: the ride status line on Home's booked-seat card (05 M11, S0-86; B38).

Notes as built:

- No migration: `get_home` has returned `driver_started_at` on `next_occurrence` since `20261218190000_b38a_driver_started_reads.sql`; `parseHome` dropped it. It now keeps it as `driverStartedAt` (absent or null is null).
- `rideStatusLine(next, now)` (`features/home/trip-day-entry.ts`): a booked seat only; none before T−60 and on an ended trip; "Ride hasn't started yet" (neutral strip, clock icon, no bottom line) until the driver's own Start trip tap; then "On the way · live" with the red dot, as the passenger's trip day draws it. It reads `driverStartedAt`, not the trip's state, because the clock can start a trip the driver has not tapped (`start_trip`, 20261218110000). The driver's card has no line.
- Home reads on focus and, with this part, again when the app returns to the foreground with Home on top (`useHome` listens to `AppState`, as the tab counts do); the Opus critique found that a locked phone would otherwise keep "hasn't started yet" for good (red test in `home-queries.test.tsx`). A re-read that gets no answer on that return (a throw or the 10 s timeout, i.e. offline) keeps the loaded Home with the failure's clock (so "Today"/"Tomorrow" names the right day), marked `stale`, and hides the status line and Open trip day until an answer comes (S0-88: they wait for the connection). A refusal (`account_inactive`) or a failed read on focus still clears Home, as before. The line is not pushed live while the screen stays in view (M11's `live:` topic read is a later part), and "Running late · at CST about …" and the live-updating pickup range need live data, so they are not here.
- Found while checking main: the passenger's trip day (`trip-day-passenger.ts`) decides `live` from `trip.status === 'in_progress'` and does not read `driverStartedAt` (it is parsed in `PassengerTrip` and unused in `apps/mobile/src`). On a trip the clock started before the driver tapped, it shows "On the way · live" too early. Left for its own small part: not this PR's files.

## CHANGELOG

### Added

- B38: Home's booked-seat card shows "Ride hasn't started yet" from 60 minutes before departure and "On the way · live" once the driver has tapped Start trip.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): DS-07 part 2, the ride status line on Home (reads driver_started_at). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                    | Recorded in full                     |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Tue 22 Dec 2026 | B38 | Decided by Claude: Home's "On the way · live" follows the driver's own Start trip tap (`driver_started_at`), not the trip's state, so a clock-started trip still reads "hasn't started".                                                                                                                    | `docs/notes/b38-home-status-line.md` |
| Tue 22 Dec 2026 | B38 | Decided by Claude (the coordinator's process call, not the student's): a fourth targeted Opus check on the code added after the first review round, because each of the three earlier checks found a real fault in the previous fix (all proven, all fixed with a red test). It adds review and skips none. | `docs/notes/b38-home-status-line.md` |
