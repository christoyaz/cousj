# b21-demo-chain-flow

One phone flow that plays demo scenes DS-02 to DS-08 in a row, on one reset, with the demo script's people.

## CHANGELOG

### Added

- B21: the phone flow `demo/core-scenes`, the live demo scenes in one run (suite `demo-chain`, run by hand).

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the chained demo flow and its day settings, not yet run. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sun 27 Dec 2026 | B21 | Decided by Claude: the chained flow plays both people on one Android device, signing each in in turn, in its own suite `demo-chain`. On a seeded holiday Monday it publishes a one-day trip. The lock-screen pushes, the car moving on the passenger's screen, the navigation app and the console's half of DS-08 are left to the hand run; the console half stays the Playwright flow on its own data. DS-04's "no late line" is not proven: the lane has no route server, so "Accept anyway?" is answered if it shows. | this row         |
