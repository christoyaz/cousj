# b29-series-lock

A series run no longer deadlocks with a driver's cancel of a weekly trip (issue #785). The hourly job's own series
lock changes with it, in docs/notes/b29-materialise-error.md's migration.

## CHANGELOG

### Fixed

- B29: filling one weekly series no longer blocks a driver's cancel with a database deadlock.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): a racing test that reproduces issue #785, then the lock strength. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B29 | Decided by Claude (technical). `materialise_series` locks its series FOR NO KEY UPDATE, not FOR UPDATE, so a driver's cancel (which needs KEY SHARE on the series) does not wait on it; runs and series edits still do. The job's cursor does the same. |     |
