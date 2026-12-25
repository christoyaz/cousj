# b45-settings-bounds

The shared bounds fixtures of 06 §11 (B45).

## CHANGELOG

### Fixed

- B45: the console's settings check compares choices and bounds as the database does.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B45  | Cloud thread (Claude Sonnet): shared settings-bounds fixtures for Vitest and the database. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B45 | Decided by Claude: the database side of the bounds fixtures is an integration test, not pgTAP, whose runner cannot read a file outside supabase/tests. | this row         |
