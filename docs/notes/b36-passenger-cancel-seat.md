# b36-passenger-cancel-seat

B36 part 5: the passenger's Cancel my seat (M31) on the trip page, over the server's cancel terms.

## CHANGELOG

### Added

- B36: a passenger with a confirmed seat can cancel it from the trip page. "Cancel your seat?" reads the server's terms; a cancel less than 2 hours before departure shows the late notice naming the driver, a free one shows none, and the snackbar says "Seat cancelled. {name} was notified."

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the passenger's Cancel my seat sheet, hooks, M26 action. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full                                               |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Mon 21 Dec 2026 | B36 | Decided by Claude: a confirmed seat only gets the Cancel my seat action on M26 (a boarded or finished seat has none); the late notice has no fee amount until the wallet (X6) brings its fee line; the "Seat cancelled" snackbar lives on the page, so it survives the re-read of get_trip that no longer finds the seat. The weekly seat's scope (M29) and M32 (review the driver's changes) are not in this part. | apps/mobile/src/features/trip/screens/PassengerCancelSheet.tsx |
