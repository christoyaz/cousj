# b77-ratings-switch

An admin can now switch ratings on from the console; `features.ratings` stays off until the new privacy notice, the phone run and the student's sign-off.

## CHANGELOG

### Added

- The console can switch ratings on or off (it stays off).

## AI-USAGE

| Date            | Step | What was done                                                      |
| --------------- | ---- | ------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B77  | Cloud thread (Claude Sonnet): the switch's migration, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B77 | Decided by Claude (technical). The switch is opened by X4's own migration, as 06 §9.10 asks, with the value left false; turning it on waits for the new privacy notice and the student's sign-off. | 06 §9.10         |
