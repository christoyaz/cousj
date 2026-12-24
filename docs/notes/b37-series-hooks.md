# b37-series-hooks

B37 part 3a of 5 (the passenger's weekly seat): standing seats follow their series and a block.

## CHANGELOG

### Added

- B37: a standing weekly seat pauses when its series is paused, comes back when the series resumes (unless the passenger is suspended or blocked), and ends when the series ends (the passenger is told) or when either member blocks the other (nobody is told, so the block stays hidden).

## AI-USAGE

| Date            | Step | What was done                                                                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the trip_series status trigger, private.end_standing_seat, block_user with the standing seats. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Recorded in full                                        |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (coordinator's go, 23 Dec): the standing seats follow their series through a trigger on trip_series.status, not through edits of PR 734's three RPCs, so the driver's pause, resume and end, a suspension that pauses the driver's series, the end-date job and deletion are all covered and no other thread's function body is touched. A resumed series brings back only the seats whose passenger is an active member with no block to the driver; the others stay paused until their own reason lifts. A block ends the pair's standing seats silently (a notice would show the block); block_user is re-created from 20261216220000 for it, with the seats locked between the requests and the bookings (03 §1.8). Suspension and ban of a member are left to the part that follows the ban thread's functions once they land. | supabase/migrations/20261223320000_b37_series_hooks.sql |
