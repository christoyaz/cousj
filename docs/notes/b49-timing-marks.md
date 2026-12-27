# b49-timing-marks

B49: the three timing marks 05 §16 names, for a phone session: `home_ready`, `search_results` and `pin_ready` in the
device log of development, e2e and staging builds. A production build writes nothing.

## CHANGELOG

### Added

- Test builds write how long a search and the pin screen's map took, for the speed checks on a phone.

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                            | Recorded in full            |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Sun 27 Dec 2026 | B49 | Decided by Claude: a mark is a fixed name and milliseconds in the device log, in development, e2e and staging builds; `home_ready` has no duration (from `am start`). `pin_ready` ends at the map's full load (tiles drawn), later than "interactive", so it errs on the slow side. A session counts only runs with no failed read. | apps/mobile/src/lib/perf.ts |

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B49  | Cloud thread (Claude Sonnet): the app's three timing marks, test-first. |
