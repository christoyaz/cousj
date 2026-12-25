# b03a-lint-heap

The lint step ran out of Node's default heap on the runners.

## CHANGELOG

### Fixed

- B03a: the lint script gives ESLint 8 GB of heap, so the static job no longer dies at the 4 GB default.

## AI-USAGE

| Date            | Step | What was done                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B03a | Cloud thread (Claude Sonnet): raised the lint script's memory limit after two static jobs failed. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                    | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B03a | Decided by Claude: ESLint runs with an 8 GB heap limit (the runners' default is 4 GB; pr-checks runs 51827939894 and 51829962640 ran out). What it checks is unchanged; splitting the lint by package stays a later option. | this row         |
