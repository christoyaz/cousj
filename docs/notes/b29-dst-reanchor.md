# b29-dst-reanchor

The nightly job that keeps weekly trips at their Beirut time when Lebanon changes its clock rules (B29 part 3).

## CHANGELOG

### Added

- B29: a nightly `dst-reanchor` job puts weekly trips back to their Beirut time if Lebanon changes its clock rules after they were made.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the dst-reanchor job and its RU-DST tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |     |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B29 | Decided by Claude: `dst-reanchor` recomputes each future occurrence from its own stored Beirut wall time (`private.series_trip_times`, kept by triggers), not from the series' template, so it never undoes a driver's time for one date or depends on `trips.detached`. A move is a system edit (03 §3.8 steps 1 to 4) with `trip.edited` to passengers and requesters, one push a member a run; a move the driver's other trip refuses is left and named in `job_runs`; one onto a seat of the driver's own is made (the Beirut time is what was promised) and named. An edit of either time re-anchors both sides, as the driver saw them. |     |
