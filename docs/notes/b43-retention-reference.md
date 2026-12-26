# b43-retention-reference

## CHANGELOG

### Added

- Privacy: the nightly job now also removes holidays older than 2 years and job records older than 90 days.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the job-run and holiday steps of the job. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                           |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: the audit log purge waits (nothing is 12 months old before late 2027 and it needs a chain checkpoint design); job runs are purged on their own. |     |
