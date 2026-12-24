# b20-console-review

Fixes from the deep check of the console pages (B20): a contest decision stays with its contest.

## CHANGELOG

### Fixed

- B20: in the staff console, a decision can no longer move to another contest, losing a decide race is said, and a decision confirmed offline fails instead of being sent later.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B20  | Cloud thread (Claude Sonnet, Opus reviewers): deep check of the console pages and fixes. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B20 | Decided by Claude: the console's mutations run with networkMode "always", so offline they fail with "No connection" instead of pausing and running later. A staff decision must never be sent without a click the staff member can still see. Queries keep the default, so lists are read again on reconnect. |                  |
