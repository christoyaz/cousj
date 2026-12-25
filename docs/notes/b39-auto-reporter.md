# b39-auto-reporter

The console says which reports the system filed itself (B39).

## CHANGELOG

### Changed

- B39: a report the system filed itself now reads "Automatic" in the console's queue and detail, not "Deleted member".

## AI-USAGE

| Date            | Step | What was done                                                                                                           |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B39  | Cloud thread (Claude Sonnet): failing tests, then the `automatic` mark on the two report reads and the console's label. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                              | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B39 | Decided by Claude: a report reads as automatic only when it has no reporter and its frozen evidence says `automatic`, so a deleted member's report is never mistaken. | 06 §9.3          |
