# b14b-request-chips

The time chip on each passenger's request area on the driver's Find passengers map (design 07 §6.4, S0-104).

## CHANGELOG

### Added

- B14b: each request area on the Find passengers map shows the time the passenger needs.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the request pins' time chips, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                         | Recorded in full |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B14b | Claude decided: the chip reads "by 07:55" for a time to arrive by and the time alone for a time to leave at, and sits further out than a stop's, past the badge. | 07 §6.4          |
