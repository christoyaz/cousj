# b21-scene-coverage

A check names every demo scene that has no test (B21).

## CHANGELOG

### Added

- B21: a unit check that every core demo scene has a test, with the missing ones listed by name.

## AI-USAGE

| Date            | Step | What was done                                                         |
| --------------- | ---- | --------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the scene-coverage check and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                           | Recorded in full              |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude. `scene-coverage` runs as a unit test. It passes today with one scene part (the iPhone's, DS-12) listed as missing in the script itself; a new gap fails, and so does a listed part once it has a test. Tags alone prove no run. | 09 §4.12; `scene-coverage.ts` |
