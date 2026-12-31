# b16a-host-status

Issue 1353: `ops-health` reported `backup_fresh` and `disk_ok` false on staging because a function of the self-hosted
runtime cannot read a mounted file. The backup job now writes the two facts to the database too.

## CHANGELOG

### Fixed

- B16a: the health check reads the last backup and the disk use again on the self-hosted stack.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B16a | Cloud thread (Claude Sonnet): cause shown on the pinned image, host status in the database. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                               | Recorded in full     |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Mon 28 Dec 2026 | B16a | Decided by Claude: the host's facts reach `ops-health` through the database, not through a fork of upstream's pinned router; the PC manager offered both on the issue. | design 01 §14.5 note |
