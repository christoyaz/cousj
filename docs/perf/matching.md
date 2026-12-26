# Search timing and plan (B30, B47)

The record design 04 §2.8 asks for. Measured Sat 26 December 2026 on commit `914437f0b`, on a local Supabase stack
(PostgreSQL 17) in a Linux cloud machine with 4 CPU cores. Fictitious data; nothing was run against staging for this
record.

## `search_trips` (target: p95 at most 50 ms with 2,000 scheduled trips in the 7-day horizon)

Run again with `load/data/search-p95.sql` (its header holds the command). It adds 2,016 scheduled trips, 336 a day on
each of the next 6 days, half each way, each with its own driver, two confirmed riders and four stops, then times 600
searches inside the database, one at a time, as a signed-in member. The transaction is rolled back. The script was run
twice; both results are given.

| Where the trips are               | p50          | p95          | max        | Rows returned (mean, max) | Target |
| --------------------------------- | ------------ | ------------ | ---------- | ------------------------- | ------ |
| spread evenly over the 9 campuses | 2.4 – 2.9 ms | 4.8 – 5.5 ms | 17 – 19 ms | 1.6, 10                   | met    |
| all on one campus (CST)           | 12 – 14 ms   | 24 – 26 ms   | 53 – 58 ms | 10.8, 20                  | met    |

The stops matter: without them the one-campus p95 was 8.5 ms, a third of the figure with them.

The plan reads `trips` through `trips_search_idx` (campus, direction, departure time). From a one-campus run, one
search (long lines cut):

```
->  Index Scan using trips_search_idx on trips t  (cost=0.30..88.30 rows=1 width=181) (actual time=0.582..7.647 rows=18 loops=1)
      Index Cond: ((campus_id = $28) AND (direction = $12) AND (departure_at > ($10 + make_interval(...
      Rows Removed by Filter: 96
```

The planner picks that index at this size; with 12,000 trips it used `trips_route_line_idx` instead
([the load test's local record](../../evidence/load/2026-12-23-local-run.md)).
`supabase/tests/database/82-campus-search.test.sql` keeps `trips_search_idx` in use on its own fixture
([the B47 record](../../evidence/perf/2026-12-23/search-plan.md)).

What these figures are not:

- Not the method design 04 §2.8 names (the demo generator at 10×). The data is this script's own, with every campus
  given the same share and straight-line routes, which make the corridor test cheaper than real road shapes.
- Not the whole request: no HTTP, PostgREST or token check.

A heavier run with copies of the demo's routes is in the load test's local record: 85 ms p95 at 12,000 trips (4,000 a
day, about 12 times the daily density here), and 27 ms for one search at the busiest campus at 1,200 trips.

## `search-trips` end to end (target: p95 at most 800 ms, warm)

No new run. From [the staging reads of 24 December 2026](../../evidence/load/2026-12-24-staging-reads.md), with about
115 ms of network included: through the function, warm calls of one member 128 to 150 ms, and the first call of each
further member 198 to 251 ms. Within the target for warm single calls,
but the record does not say how many rows those calls returned, so this is **not shown for a search that finds trips**.

Cold starts, reported apart as the design asks, from the same record: 841 ms for the first call of all, 597 ms after 90
s idle, and 883 and 664 ms after 150 s idle (one sample each).

Also above 800 ms: many members making their first search at the same instant
(the same record, and [the stepped run of 26 December](../../evidence/load/2026-12-26-staging-stepped-search.md)). Most
of those searches matched no trip (see the dated corrections in both files), so the time of a burst of searches that find trips is not known. A burst is a real morning, so it is written here.

Not measured: the detour refinement through the route server. Every staging figure above was taken before the route
server ran on staging (26 December, 12:42Z).

## Still open for design 04 §2.8

- OSRM `/table` p95 on the staging host (`perf/osrm-table.js` is not written).
- `search-trips` p95 with the refinement on, and 20 searches a second sustained on staging.
- Driver-side pins with refinement.

A further staging run needs a new reason (the PC manager's decision of 26 December 2026, pull request 1137).
