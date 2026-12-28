# b91-saved-rides-switch

`features.saved_searches` becomes editable and stays off, now that its job is capped and its alert page has a
try-again. Turning it on still waits for the privacy notice that names saved rides.

## CHANGELOG

### Added

- B91: saved rides can be switched on and off from the console; they stay off.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B91  | Cloud thread (Claude Sonnet): the switch migration, its test and records. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                           | Recorded in full     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Mon 28 Dec 2026 | B91 | Decided by Claude: the saved rides row is editable ahead of the B97 gate migration, as for ratings; the value stays false until the notice and go. | `docs/gates/G-X7.md` |
