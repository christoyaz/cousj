# b23-production-guard

The database part of the production guard (design 02 §14.6, T-SEED).

## CHANGELOG

### Added

- A database check that names any demo data or demo setting a production database holds (B23).

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B23  | Cloud thread (Claude Sonnet): `private.production_guard()` and its pgTAP T-SEED cases, test first (§14.6). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B23 | Decided by Claude: the guard is one database function the host's scripts ask; it also refuses a deployment that still lets the demo tenant sign in. The mock wallet rule comes with X6, since no wallet table exists yet. | 02 §14.6         |
