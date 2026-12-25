# b14b-result-chips

The other drivers on the Search results map: grey routes, hollow circles and grey-ink chips (design 07 §5.3, §6.4).

## CHANGELOG

### Added

- B14b: Search results show the other drivers in grey on the map, each with its pickup estimate or leaving time.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the other drivers on the results map, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                          | Recorded in full |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B14b | Claude decided: another driver's circle sits at their end away from the campus (their start to a campus, their destination from it), since from a campus every start is the campus. No chip to a campus without a pickup estimate, never the driver's start time. | 07 §5.3          |
| Wed 23 Dec 2026 | B14b | Claude decided: the marker set's colour test also allows the `map.routeAlt` token, the design's grey for another driver's circle; every colour still comes from a token.                                                                                          | 07 §5.3          |
