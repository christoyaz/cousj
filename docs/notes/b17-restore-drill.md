# b17-restore-drill

## CHANGELOG

### Added

- B17: a restore drill on the local stack (`pnpm drill:restore`): back up, restore into a scratch database, replace the local database, and check it.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Wed 23 Dec 2026 | B17  | Cloud thread (Claude Sonnet): the local restore drill and runs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B17 | Decided by Claude: after a live restore the retention job is run by hand before the deploy, since a restore brings expired rows back; no host script change.                                                                                                                                            |     |
| Wed 23 Dec 2026 | B43 | Design gap, open: 02 §6.13.5 purges `audit_log` rows after 12 months except money actions, which breaks the hash chain that `private.verify_audit_chain` checks; it needs a checkpoint design before late 2027, when the first rows turn 12 months old. Not built (decided by the coordinator session). |     |
| Thu 24 Dec 2026 | B17 | Decided by Claude: after a live restore every unsent push is cancelled before the deploy (no age limit: all of them come from the backup or from jobs working on its old data); the inbox keeps the messages. Runbook step, run by the drill.                                                           |     |
