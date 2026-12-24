# b49-bundle-baseline

The size part of the performance baseline that needs no phone (B49; 05 §16).

## CHANGELOG

### Added

- B49: a size baseline for the app's JavaScript and the console, and a check that fails when either grows by more than 10 %.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B49  | Cloud thread (Claude Sonnet): the size check, its tests and the measured baseline. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                                                        | Where  |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Wed 23 Dec 2026 | B49  | Decided by Claude: a bundle more than 10 % over its baseline fails, as 05 §16 says, and a new baseline is the recorded exception. The 6 MB budget only warns, since the app is already 28 % over it and a failing check would stop every merge. | 05 §16 |
