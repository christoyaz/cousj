# arrived-needs-code

« I've arrived » never ends a trip the driver never started (B38).

## CHANGELOG

### Fixed

- B38: « I've arrived » no longer ends a trip the driver never started. On such a trip it works only for a seat boarded by its pickup code, and completes only that seat.
- B38: a passenger who finished their ride can still read its summary if the driver then interrupts the trip.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the confirm_arrival rule for trips never started, test-first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full  |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Thu 24 Dec 2026 | B38 | Decided by the PC manager on the student's delegation: « I've arrived » never ends a trip the driver never started (`driver_started_at` null); it is refused unless the passenger's own seat was boarded by the pickup code, and then completes only that seat. A driver who forgot Start is covered by « Arrived » and the auto-close. A seat already completed may still be confirmed (it ends nothing).                                          | This row; 03 §4.7 |
| Thu 24 Dec 2026 | B38 | Decided by Claude (after review): `interrupt_trip` is refused when no seat is on board and one is `completed` (on a never-started trip a passenger can finish by code), so a ride that happened is not cancelled under it.                                                                                                                                                                                                                          | 03 TR-7           |
| Thu 24 Dec 2026 | B38 | Decided by Claude: after `interrupt_trip` cancels a trip (a seat still on board) on which another seat had completed, that completed seat stays `completed` and `get_trip_wrap_up` still answers its passenger and the driver (the trip has ended); the cancelled seat's passenger reads nothing, as on any cancelled trip. With b38-wrapup-cancelled's rule, a no-show-marked seat reads too; an unmarked seat under a system dispute is left out. | This row; 03 TR-7 |
