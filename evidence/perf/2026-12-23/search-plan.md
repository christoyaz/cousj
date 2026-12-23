# B47: the search plan with every campus seeded (Wed 23 Dec 2026)

Local stack. The nine open campuses, 150 fictitious trips each way for each (2700 trips), then one
`search_trips` call for CST with `auto_explain` (nested statements, analyze). The function's own plan reads
`trips` through `trips_search_idx`; `supabase/tests/database/82-campus-search.test.sql` keeps that true.

The lines of the plan that touch `trips`, pasted from the run (long lines cut at 200 characters):

```
                  ->  Index Scan using trips_search_idx on trips t  (cost=0.29..92.11 rows=1 width=135) (actual rows=1 loops=1)
                        Index Cond: ((campus_id = 'f7b06194-b9f0-46fe-980a-80e882b10b78'::uuid) AND (direction = 'to_campus'::public.trip_direction) AND (depart
                        Filter: ((route_line IS NOT NULL) AND (seats_booked < seats_total) AND (driver_id <> '5b000000-0000-4000-8000-000000000002'::uuid) AND (
                        Rows Removed by Filter: 2
```
