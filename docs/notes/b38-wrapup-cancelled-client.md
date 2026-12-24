# b38-wrapup-cancelled-client

B38, trip day fault 10, client part: a passenger marked absent (or a driver whose « Driver didn't come » waits) can open the wrap-up and contest after the driver interrupted the trip. The server part (`get_trip_wrap_up` answering a cancelled trip for its marked seats) is a separate pull request, `step/b38-wrapup-cancelled`; this one has no effect against a server without it (the read is refused as before and the sheet shows its retry state).

Notes as built:

- `WrapUpHost` / `opensWrapUp` treat `cancelled` like `in_progress` for a seat the page can tell is marked: `passengerSeatMarked` (`no_show`; `disputed` too while the trip runs) and `driverSeatMarked` (`driver_no_show`; `disputed` too while it runs), in `trip-wrap-up.ts`, used by `TripRoute` and the passenger's day. On a cancelled trip a `disputed` seat does not open the sheet: the interruption with a reason other than `other` also disputes seats, with no mark, and the server refuses those (`invalid_state`), so the page cannot tell them from a contested mark. Residual: a passenger who contested and comes back to an interrupted trip does not reach « Withdraw » from the trip page; the contest and its decision are unaffected.
- The result's title on a cancelled trip is the mid-trip one (« Marked as absent » and so on), never « Arrived at … ».
- Design 05 M41 has an as-built line.
- Proof: `TripRoute.test.tsx` (2 red before, record `lanes/B38-day/red-wrapup-cancelled-client.txt`; four guard cases for seats that read cancelled_by_driver, completed, disputed, confirmed), `trip-wrap-up.test.ts`. Not seen on a device.

## CHANGELOG

### Fixed

- Trip day: a passenger marked absent can still contest after the driver interrupts the trip (with the matching server change).

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the wrap-up opens for a marked seat on an interrupted trip. |
