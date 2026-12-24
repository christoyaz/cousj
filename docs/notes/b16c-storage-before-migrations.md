# b16c-storage-before-migrations

A fresh host could not install: a migration writes a Storage table before Storage had made it (B16c). The fresh
install that proved the fix ran in a cloud VM with no systemd, so the systemd timers were not tested on the empty
server.

## CHANGELOG

### Fixed

- B16c: a first install on an empty server no longer stops at the data export migration; the deploy starts Storage before the database updates.

## AI-USAGE

| Date            | Step | What was done                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16c | Cloud thread (Claude Sonnet): found by a fresh install; deploy.sh starts Storage before the migrations. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                   | Recorded in full |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B16c | Decided by Claude: deploy.sh starts Storage early only when its bucket table is not ready for the migrations, as it does for Realtime; a later deploy starts nothing more. | design 01 §5.4.5 |
