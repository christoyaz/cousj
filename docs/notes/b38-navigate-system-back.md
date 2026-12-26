# b38-navigate-system-back

B38: the Navigate page no longer pops the trip day when the system back left it during a hand-over.

## CHANGELOG

### Fixed

- B38: with a saved navigation app, pressing the system back while the phone was still opening it no longer takes the driver past the trip day to Home.

## AI-USAGE

| Date       | Step | What was done                                                                                                          |
| ---------- | ---- | ---------------------------------------------------------------------------------------------------------------------- |
| 2026-12-26 | B38  | Cloud thread (Claude Sonnet): wrote the two failing tests first, then the leave flag that a popped Navigate page sets. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                        | Recorded in full                                        |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Sat 26 Dec 2026 | B38 | Decided by Claude: a Navigate page that unmounts counts as left, so a hand-over that finishes later calls no `back`; the phone's saved app name is still stored when it opened. | apps/mobile/src/features/trip/screens/NavigateRoute.tsx |
