# b38-wrapup-cancelled-client

B38, trip day fault 10, client part: a passenger marked absent (or a driver whose « Driver didn't come » waits) can open the wrap-up and contest after the driver interrupted the trip. The server part (`get_trip_wrap_up` answering a cancelled trip for its marked seats) is on main (#896). A refused read on an interrupted trip (`invalid_state`) closes the sheet by itself (main's `noResult` effect), so a passenger or driver the server will not answer meets the plain day, not an error state.

Notes as built:

- `WrapUpHost` / `opensWrapUp` treat `cancelled` like `in_progress` for a seat the page can tell is marked: `passengerSeatMarked` (`no_show`; `disputed` too while the trip runs) and `driverSeatMarked` (`driver_no_show`; `disputed` too while it runs), in `trip-wrap-up.ts`, used by `TripRoute` and the passenger's day. On a cancelled trip a `disputed` seat does not open the sheet: the interruption with a reason other than `other` also disputes seats, with no mark, and the server refuses those (`invalid_state`), so the page cannot tell them from a contested mark. Residuals: (1) once the contest is sent the seat reads `disputed`, so at the next re-read of the trip (a topic update, a return into view) the sheet on an interrupted trip closes by itself, and a passenger who comes back does not reach « Under review » or « Withdraw » from the trip page; the contest and its decision are unaffected. (2) A driver whose only marked seat belongs to a rider who is blocked, banned, suspended or deleting meets the sheet only for a moment: `get_trip_wrap_up` leaves such a rider out (`private.person` is null) while `get_trip` still lists the seat, so it answers `invalid_state` and the sheet closes by itself (the `noResult` effect), leaving the plain day.
- The result's title on a cancelled trip is the mid-trip one for the side that was marked (« Marked as absent », « A passenger says you didn't come »); any other viewer reads « Trip finished »; never « Arrived at … ».
- On an interrupted trip the driver's list keeps every seat the server answers (completed seats of TR-7 and marked ones); the neutral « still under way » title and the outcome-only list stay for a running trip. Merged with main's TR-7 change (`completedSeat`) by hand; red record `lanes/B38-day/red-wrapup-cancelled-client-merge.txt`.
- Design 05 M41 has an as-built line.
- Proof: `TripRoute.test.tsx` (2 red before, record `lanes/B38-day/red-wrapup-cancelled-client.txt`; guard cases for seats that read cancelled_by_driver, disputed, confirmed, and for a driver whose seats read no_show or disputed (a seat that completed opens it by TR-7, separate cases)), `PassengerDayRoute.test.tsx` (the passenger's day: opens and hides the day, Done shows it; disputed opens nothing; three mutants of the day route each turn it red), `trip-wrap-up.test.ts`. Not seen on a device.

## CHANGELOG

### Fixed

- Trip day: a passenger marked absent, or a driver whose « Driver didn't come » waits for a contest, can still contest after the driver interrupts the trip (with the matching server change).

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the wrap-up opens for a marked seat on an interrupted trip. |
