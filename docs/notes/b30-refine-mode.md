# b30-refine-mode

B30 part 1b-ii, trip-quote's `refine` mode (04 §2.3): the call that wires the computation of 1b-i to the read of 1a. Of the server's refined ranking: 1a `svc.refine_context`, 1b-i the computation, 1b-ii this mode, 2 the search-trips function and the api-client switch.

Notes as built:

- `POST {mode: "refine", campus_id, direction, point: {lat, lng}, trip_ids}` with the member's token, no other key, one to ten distinct trip ids (`invalid_input` before any call otherwise). The function calls `public.begin_trip_quote` in its `pin` mode with the member's token (the active member, the campus, the direction, E11's pin area and the shared limit), then `svc.refine_context` (part 1a, which leaves out every trip the member's search could not show), then ONE OSRM `/table` over the pin and the distinct stop points of the trips (at most 61 points; every stop but the two ends is the centre of its 08 V-9 area, see b30-refine-context and b30-refine-core). Nothing is stored.
- Per trip the winner position is the one whose chain reaches the campus first (to the campus; the last drop-off from the campus), ties by the smaller largest shift of an existing stop, then the earlier position (03 §3.7 step 4). `detour_s` and `detour_m` are the new line minus the line as it stands, both from the matrix, never negative; a trip over `match.max_detour_s` (1200 s), or with no position OSRM can route, is left out. `detour_min_display` is `ceil(detour_s × the time-of-day factor at the stop ÷ 60)`; `breaks_promise` is only a flag, never a filter.
- The answer is `{mode, results}` and each result `{trip_id, route_version, detour_s, detour_min_display, breaks_promise}` through part 1b-i's `toMemberView`: the detour in whole `match.detour_bucket_s`, nothing that places a stop (08 V-9). 04 §2.5 is amended (bucketed answer, public points, one matrix). The log line is `trip-quote: ok 200` (or `ok_estimates_only`).
- OSRM unconfigured, unreachable, slow (the OSRM call has a 4 s budget, counted after the two reads, 04 §2.3; a stalled call is not aborted but is no longer waited for) or answering a wrong shape is `{mode: "estimates_only", results: []}` with status 200: the search keeps today's estimate and order (part 2 tests that). A refused member call keeps its own status (403, 429 and so on); any other fault is a 500 that says nothing of it.
- The parser of the body is `refine-parse.ts` (kept apart so the computation stays pure). The old handler test that used `refine` as an example of an unknown mode now uses `sideways`.
- search-trips asks for no refine while routing is off (`OSRM_URL` unset, as on staging until a graph is installed): the answer is the same `estimates_only`, one call sooner (24 Dec: the failing second call cost about 0.1 s under load).
- Needs part 1a deployed first (the function reads `svc.refine_context`); until then a refine call is a 500 and the search keeps its estimates.

## AI-USAGE

| Date            | Step | What was done                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B30  | Cloud thread (Claude Sonnet): trip-quote's refine mode, wired to the matrix computation, for the search ranking. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical; B30 split agreed by the coordinator): refine answers `estimates_only` with status 200 when OSRM is missing or fails, so the search degrades to today's order without an error. | 04 §2.3          |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical, privacy-narrowing; the residual goes to the student): refine's member answer is bucketed, 04 §2.5 amended; the exact numbers stay inside the function (see b30-refine-core).   | 08 V-9           |
| Thu 24 Dec 2026 | B30 | Decided by Claude (technical): with routing off (`OSRM_URL` unset) search-trips asks for no refine, since the answer could only be `estimates_only`.                                                         | 04 §2.9          |
