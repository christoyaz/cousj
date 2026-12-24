# b21-search-flow

The Android search flow searched two days on for Karim's trip. During the closure the seed has no such trip that day,
and Maya holds a seat on the trips it does have, so the list came back empty.

## CHANGELOG

### Fixed

- B21: the Android search flow searches the seed's next trip of Karim's, as a passenger with no seat on it.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the search flow's passenger and day, with tests; the search replayed on a local stack. Not run on an emulator. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                               | Recorded in full          |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude: the automatic search flow signs in as Rana, not DS-03's Maya, who holds a seat on the only trip of Karim's to CST that the bare seed has on every day. The demo scene and the seed are not changed. | `tools/ci/maestro-run.ts` |
