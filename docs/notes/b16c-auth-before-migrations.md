# b16c-auth-before-migrations

A first install on an empty host stopped at a migration that reads Auth's session table (B16c).

## CHANGELOG

### Fixed

- B16c: a first install on a new server no longer stops half way through the database setup.

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16c | Cloud thread (Claude Sonnet): the weekly smoke job's trial found the failure; fixed in deploy.sh, tested. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                      | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B16c | Decided by Claude: deploy.sh starts Auth before the migrations on a fresh database, as for Realtime and Storage, rather than editing the merged migration or banning SQL functions over auth. | design 01 §5.4.5 |
