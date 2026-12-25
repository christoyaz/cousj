# b79-urgence-switch

`features.urgence` becomes editable now that M50 is on main; it stays off.

## CHANGELOG

### Changed

- B79: an admin can now turn the Emergency screen on from the console's settings (`features.urgence`); it ships off.

## AI-USAGE

| Date            | Step | What was done                                                      |
| --------------- | ---- | ------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B79  | Cloud thread (Claude Sonnet): the switch's migration, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Fri 25 Dec 2026 | B79 | Decided by Claude (technical). The switch is opened by B79's own migration, as 06 §9.10 asks, with the value left false; turning it on stays an admin's act, after the student's sign-off. | 06 §9.10         |
