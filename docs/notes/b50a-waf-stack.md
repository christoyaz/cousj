## CHANGELOG

### Added

- Test WAF, part 2: the lane runs in front of the local stack, keeps none of a matched value in its log, and excludes its false alarms one argument at a time.

## AI-USAGE

| Date            | Step | What                                                                                                                                      |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50a | Claude ran the API suites through the WAF in detection and blocking mode, hardened its log, and drafted parts of dossier annexes I and J. |

## decisions-log

| Date            | Decision                                                                                                                                                | Why                                                                         | By     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------ |
| Thu 24 Dec 2026 | The test WAF writes no matched value: each log entry is rebuilt from its ID, time, method, path shape, blocked flag, rule IDs and known argument names. | A matched value can be a message, a position, a name or a token (08 §19.1). | Claude |
| Thu 24 Dec 2026 | False alarms are counted with level 2 rules on and excluded per host, path, argument and rule.                                                          | A level 2 match on a call that succeeds is otherwise not logged.            | Claude |
