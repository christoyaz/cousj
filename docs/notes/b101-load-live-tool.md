# b101-load-live-tool

B101, part 2d-ii-a: `tools/load/live.ts`, the tool that prepares the live-location load on the local stack. `node tools/load/live.ts plant --tokens <file> --out <file> [--sessions <n>]` reads the fictitious members of the token file (part 2a-ii), gives each session one demo driver and three different riders (as many sessions as the members allow, at most `--sessions`, 1 to 40, 7 by default), and writes for each a started trip, three confirmed seats and the trip's active live session to the local database as its owner, with the live-location flag on. The sessions file is written before the database is touched, outside the repository, readable by its owner alone, and the tool refuses to plant over an existing one. `undo --live <file>` deletes exactly what was planted and puts the flag back to the saved value (only `true` or `false` are accepted, and plant refuses any other before it writes); the sessions file stays after an undo and is deleted by hand, since the next plant refuses an existing file. It speaks to the local stack's database container on this machine's own default Docker context and refuses `DOCKER_HOST` or `DOCKER_CONTEXT`; every id that reaches SQL is a checked uuid. Nothing here touches staging, and the live k6 script that reads the sessions file follows in the next part.

## CHANGELOG

### Added

- B101: `tools/load/live.ts`, which plants and removes fictitious live-location sessions on the local database for the live fan-out load.

## AI-USAGE

| Date            | Step | What was done                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the live-session planter for the local stack, rebuilt with injected deps. |
