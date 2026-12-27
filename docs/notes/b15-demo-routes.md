## CHANGELOG

### Added

- B15: the staging demo reset saves the routes from every public place to every campus and back, so those quotes do not wait for the route server.

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B15  | Claude Code (Sonnet), Opus reviews on the PR: the demo's saved routes, with tests |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical): the demo reset, not the seed, writes the pinned routes, from the host's own route server and for every campus within the pin distance, since the key holds the routing dataset's version. | 04 §3.3.5        |
