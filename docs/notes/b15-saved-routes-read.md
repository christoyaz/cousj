## CHANGELOG

### Added

- B15: a publish quote uses a saved route when there is one, so it needs no route server for it.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B15  | Claude Code (Sonnet), Opus reviews on the PR: trip-quote reads the route cache, tests first |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical): trip-quote reads the route cache by key for every publish pin and never writes it, so only seeded place pairs hit and no lookup of the places table is needed. The key has no time of day (OSRM is free-flow). | 04 §3.3.5        |
