# b30-refine-context

B30 part 1a, the service read behind trip-quote's `refine` mode (04 §2.3), the first of three parts of the server's refined ranking (1a this read, 1b the `refine` mode of trip-quote, 2 the search-trips function and the api-client switch).

Notes as built:

- `svc.refine_context(p_caller, p_campus_id, p_direction, p_pin_lat, p_pin_lng, p_trip_ids)` is service-only (`revoke` from public, anon and authenticated; `grant` to service_role), STABLE, `SECURITY DEFINER`, empty search path. The member's own call is the existing `public.begin_trip_quote` in its `pin` mode, which already checks the active member, the campus, the direction, E11's pin area and the shared limit; its `requested_by` is `p_caller`. No public function changes.
- It answers the campus end, the settings (the same keys as `svc.quote_context` plus `max_detour_s` and `detour_bucket_s`, from `match.max_detour_s` and `match.detour_bucket_s`) and the holidays once, then for at most ten trips the live stops in order with their stored legs and promises. A trip is in the answer only if the caller's own `search_trips` could show it (04 E1, E2, E5, E6, E7 on the whole line and on the cut line, E8, E9, and the no-removed-stop rule); the time window is not repeated, since the ids may come from a search at another time. Any other id is left out in silence, so the call cannot probe a trip the member cannot see, The cut line is tested as search does, but that does not hide a stop (a pin inside a circle can pass a wide corridor, and the read hands the service the exact stops): what a member reads of the result is bucketed by `trip-quote`'s refine mode (08 V-9, part 1b), and the pgTAP proves the filter by failing without it.
- No label of a stop leaves the database (it is its kind; the shared reader needs a non-empty label). Points and stop ids go to the service only, and the function that reads them never puts a point, label or stop id, nor an exact number that places one, in its answer to the member (1b).
- Ten ids at most, eleven or no list is `invalid_input` `trip_ids` `max_10`. Rows in `security/rpc-matrix.yaml`; the generated matrix test and `supabase/tests/database/82-refine-context.test.sql` (52 cases) prove it.
- No column, table or policy changes, so no `data-inventory` row.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B30  | Cloud thread (Claude Sonnet): svc.refine_context, the refine read for the search ranking. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B30 | Decided by Claude (technical; B30 split agreed by the coordinator): the refine read re-applies search_trips's visibility rules (E1, E2, E5 to E9, cut-line corridor) for the caller instead of trusting the ids it is given, and its member call is `begin_trip_quote` in `pin` mode, no new public function. | 04 §2.3          |
