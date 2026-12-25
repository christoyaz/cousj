# b36-late-move

A driver who moves a trip later at the last minute and then cancels it still gets the late-cancel mark (B36).

## CHANGELOG

### Fixed

- B36: moving a booked trip later shortly before it leaves no longer lets a following cancel avoid the late mark; the driver is warned first.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): review of cancelling and editing trips; this rule and tests. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                                                                                                       | Status           |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36  | Decided by the PC manager on 24 Dec, not by the student; proposed and built by Claude (product): a departure moved later inside the driver's late window, with a seat held, keeps counting for a later cancel or removal of that seat. Terms warn first; nothing new is stored about a member. | Recorded in full |
| Fri 25 Dec 2026 | B36  | Decided by Claude (product): a move made by the system (a clock change) does not count against the driver, and a move put back to the held time counts for nothing even after an earlier move the passenger kept (an accepted limit).                                                          | this note        |
