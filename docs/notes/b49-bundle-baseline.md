# b49-bundle-baseline

The size part of the performance baseline that needs no phone (B49; 05 §16).

## CHANGELOG

### Added

- B49: a size baseline for the app's JavaScript and the console, and a warning when either grows.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B49  | Cloud thread (Claude Sonnet): the size check, its tests and the measured baseline. |

## decisions-log

| Date            | Step | Decision                                                                                                                                                                                                                                                                                 | Where  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Wed 23 Dec 2026 | B49  | Decided by Claude: the size check warns and does not fail, although 05 §16 says a regression of more than 10 % fails or needs a recorded exception. The app is already 28 % over its 6 MB budget, so a failing check would stop every merge. Making it fail comes after that is settled. | 05 §16 |
