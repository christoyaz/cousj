# b30-detour-estimated

B30: the results list says "Detour estimated" when the server could not refine the ranking (04 §2.9): `search-trips` answered `estimates_only`, or the app read `search_trips` itself. One caption under the heading of M23; a refined list and an empty one say nothing. While routing is off (staging today) every search with a result shows it.

Still open for B30: the returned time window (`match.time_window_min`).

## CHANGELOG

### Fixed

- Search results say "Detour estimated" when the ranking rests on estimated detours.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B30  | Cloud thread (Claude Sonnet): the "Detour estimated" line on search results. |
