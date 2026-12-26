# b30-search-timing

The search's timing and plan record (design 04 §2.8), for B30 and B47. A measurement script and a document; nothing
in the app or the database changes.

## CHANGELOG

### Added

- B30: the search timing record (`docs/perf/matching.md`) and the local script that makes it again
  (`load/data/search-p95.sql`): `search_trips` p95 about 5 ms spread over the campuses and about 25 ms on one campus, with 2,016
  scheduled trips; and dated corrections: most searches of the two staging bursts through the function (14 of 17, and 55 of 55) matched no trip.

## AI-USAGE

| Date            | Step | What was done                                                                                                      |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B30  | Cloud thread (Claude Sonnet, Opus critic): measured the search on the local stack and wrote its record (B30, B47). |
