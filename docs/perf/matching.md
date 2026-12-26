# Search timing and plan (B30, B47)

The record design 04 §2.8 asks for. Measured Sat 26 December 2026 on commit `914437f0b`, on a local Supabase stack
(PostgreSQL 17) in a Linux cloud machine with 4 CPU cores. Fictitious data; nothing was run against staging for this
record.

## `search_trips` (target: p95 at most 50 ms with 2,000 scheduled trips in the 7-day horizon)

Run again with `load/data/search-p95.sql` (its header holds the command). It adds 2,016 scheduled trips, 336 a day on
each of the next 6 days, half each way, each with its own driver, then times 600 searches inside the database, one at a
time, as a signed-in member. The transaction is rolled back.

| Where the trips are               | p50    | p95    | max     | Rows returned (mean, max) | Target |
| --------------------------------- | ------ | ------ | ------- | ------------------------- | ------ |
| spread evenly over the 9 campuses | 1.8 ms | 2.6 ms | 14.4 ms | 1.6, 10                   | met    |
| all on one campus (CST)           | 4.8 ms | 8.5 ms | 19.8 ms | 10.8, 20                  | met    |

The plan reads `trips` through `trips_search_idx` (campus, direction, departure time). From the one-campus run, one
search (long lines cut):

```
->  Index Scan using trips_search_idx on trips t  (cost=0.30..87.74 rows=1 width=181) (actual time=0.594..7.463 rows=18 loops=1)
      Index Cond: ((campus_id = $28) AND (direction = $12) AND (departure_at > ($10 + make_interval(...
      Rows Removed by Filter: 96
      Buffers: shared hit=325
```

`supabase/tests/database/82-campus-search.test.sql` keeps the index in use
([the B47 record](../../evidence/perf/2026-12-23/search-plan.md)).

What these figures are not: the routes are straight lines, so the corridor test is cheaper than on real road shapes;
the trips are split evenly over the campuses, not by the demo generator's shares; and the function alone is timed, with
no HTTP, PostgREST or token check. A heavier run with copies of the demo's routes is in
[the load test's local record](../../evidence/load/2026-12-23-local-run.md): 85 ms p95 at 12,000 trips, 6 times the
target's figure.

## `search-trips` end to end (target: p95 at most 800 ms, warm)

No new run. From [the staging reads of 24 December 2026](../../evidence/load/2026-12-24-staging-reads.md), with about
115 ms of network included: 64 calls one at a time, warm calls of one member 128 to 150 ms; the first call of each
further member 198 to 251 ms. Within the target for warm single calls.

Outside the target: many members making their first search at the same instant. The same record and
[the stepped run of 26 December](../../evidence/load/2026-12-26-staging-stepped-search.md) show answers above 800 ms
then. The design counts cold starts apart, but a burst is a real morning, so it is written here.

Not measured: the detour refinement through the route server. Every staging figure above was taken before the route
server ran on staging (26 December, 12:42Z).

## Still open for design 04 §2.8

- OSRM `/table` p95 on the staging host (`perf/osrm-table.js` is not written).
- `search-trips` p95 with the refinement on, and 20 searches a second sustained on staging.
- Driver-side pins with refinement.

A further staging run needs a new reason (the PC manager's decision of 26 December 2026, pull request 1137).
