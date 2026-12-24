# b32-pin-refine-app

The app side of the driver's pin refine (B32, 04 §2.6): `getPinRefine` and its use in M28's read. It needs the database and function parts deployed; until then the rows are as the search gives them.

## CHANGELOG

### Added

- B32: the passenger requests along a driver's trip are ranked by the real detour, and one too far out of the way is not listed.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B32  | Cloud thread (Claude Sonnet): the pin refine call, its use in the pin read and tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B32 | Decided by Claude (technical), keeping the student's 18 Dec rule: the refine only ranks and drops rows; a row shows the search's estimate and no late risk; the app waits 5 s at most for it. | 05 M28           |
