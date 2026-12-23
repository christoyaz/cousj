# b30-refine-core

B30 part 1b-i, the computation behind trip-quote's `refine` mode (04 §2.3), not wired to any call yet: the OSRM `/table` client call and the pure best-insertion module. Of the server's refined ranking: 1a `svc.refine_context`, 1b-i this, 1b-ii the `refine` mode of trip-quote, 2 the search-trips function and the api-client switch.

Notes as built:

- `_shared/osrm.ts` gains `table(points, direction)`: one `/table` call from the first point to every other (`from_first`, `sources=0`) or from every other to the first (`to_first`, `destinations=0`), durations and distances; it checks the answer's shape strictly (one row of n cells, or n rows of one), returns cells for points 1 to n−1 (seconds rounded up, metres rounded), `null` where OSRM has no route, and refuses a wrong shape or fewer than two points as `unavailable`.
- `trip-quote/refine.ts` holds `readRefineContext` (at most ten trips, each held to the checks every mode that reads a trip's stops uses, plus `max_detour_s`; a fault otherwise) and `refine`: two `table` calls over the pin and the distinct stops of all trips, then per trip the pin at every position (S0 and the last stop fixed, the existing order kept). The winner is the position whose chain reaches the campus first (the last drop-off from the campus); ties go to the smaller largest shift of an existing stop, then the earlier position (03 §3.7 step 4). `detour_s` and `detour_m` are the new line minus the stored one, never negative; a trip over `max_detour_s`, or with no position OSRM can route, is left out. `breaks_promise` is a flag, never a filter. A promised stop is never earlier than its promise.
- Nothing a stop is named by leaves the module: a result holds the trip id, its route version, the seq to insert after and numbers. OSRM `unavailable` is `estimates_only` with no result; any other error is rethrown.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B30  | Cloud thread (Claude Sonnet): OSRM table call and the refine computation, not wired yet. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical): part 1b split in two (the computation, then the call) to keep each pull request near 600 hand-written lines; the coordinator agreed the 1a, 1b, 2 split. | 04 §2.3          |
