# b30-search-timing

The search's timing and plan record (design 04 §2.8), for B30 and B47. A measurement script and a document; nothing
in the app or the database changes.

## CHANGELOG

### Added

- B30: the search timing record (`docs/perf/matching.md`) and the local script that makes it again
  (`load/data/search-p95.sql`): `search_trips` p95 2.6 ms spread over the campuses and 8.5 ms on one campus, with 2,016
  scheduled trips.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B30  | Cloud thread (Claude Sonnet): measured the search on the local stack and wrote its record (B30, B47). |
