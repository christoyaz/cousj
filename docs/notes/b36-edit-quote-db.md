# b36-edit-quote-db

B36 part 3c, the database side of the trip-quote Edge Function's `edit` mode (DS-09: the driver moves a trip's
departure). Notes as built: the migration `20261222130000_b36_edit_quote.sql` adds `public.begin_edit_quote(p_trip_id)`
(the member's own call: active member, the trip's driver else `not_found`, trip `scheduled`, the shared 30-a-minute
limit), `svc.edit_quote_context(p_trip_id, p_departure_at)` (the trip, its live stops and legs, the campus end, the
settings and the holidays around the new departure) and `svc.store_edit_quote(jsonb)` (its own, smaller shape than
`svc.store_route_quote`: the trip's live stops by id in order, each within 1 m of its own point, the trip's current
route version, the trip's driver as requester, `shifts` empty). `private.check_edit_quote` still decides when
`update_trip` spends the quote. `40-edit-quote.test.sql` walks a stored quote through `update_trip`.

Not here: the Edge Function's `edit` mode and its api-client call (part 2), the time fields on M30 (part 3). The
quote carries a new departure only: a moved pin needs its own snap and is not built (`pin` and `latest_arrival_at`
edits still need a quote that matches, so the screen leaves them alone).

## CHANGELOG

### Added

- B36: the database half of the driver's edit quote (check, read and store), so a trip's departure can be moved
  with a priced route.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): `begin_edit_quote`, `svc.edit_quote_context`, `svc.store_edit_quote`. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude (technical): an edit quote is stored by its own `svc.store_edit_quote`, not by widening `svc.store_route_quote` (a third shape in a 300-line function whose insert and invite branches share a new-stop rule an edit does not have); the 03 §4.3 table lists it beside `store_route_quote`. The first PR carries the database half only. | 03 §4.3          |
