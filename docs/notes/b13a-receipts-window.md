# b13a-receipts-window

## CHANGELOG

### Fixed

- B13a: a push-receipts run that fails no longer loses its tickets: the next run still reads them.

## AI-USAGE

| Date            | Step | What was done                                           |
| --------------- | ---- | ------------------------------------------------------- |
| Thu 24 Dec 2026 | B13a | Cloud thread (Claude Sonnet): the push receipts window. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                              |     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B13a | Decided by Claude: the push receipts window is 15 to 65 minutes (was 35), so the run after a failed one reads its tickets; the older test sample of a ticket outside the window moved from 40 to 70 minutes, and a 50-minute one is now asserted due. |     |
