# b36-edit-quote-edge

B36 part 3c, the Edge Function half of the driver's edit quote (DS-09): `trip-quote` mode `edit`
(`supabase/functions/trip-quote/edit.ts` and the handler). `POST {mode: "edit", trip_id, departure_at}`: it calls
`begin_edit_quote` with the member's token, reads `svc.edit_quote_context`, routes the trip's live stops with one OSRM
call (stored legs when OSRM is down), runs the ETA chain from the new departure with no promise to wait for, and stores the
result with `svc.store_edit_quote`. `readInsertContext` is now `readTripContext(raw, withRequest, maxStops)` so the
edit reader can take six stops and no request; the insert and invite readers behave as before.

Not here: the api-client call and schema (`quoteEdit`) and the M30 time fields (next parts). The quote prices a new
departure only.

## CHANGELOG

### Added

- B36: trip-quote prices a driver's new departure (edit mode), the server half of changing a trip's time.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): trip-quote `edit` mode, `edit.ts`, handler and tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude (technical): an edit quote waits for no promise (the pickups are promised again at their new times, 03 §3.8 step 4) and falls back to the trip's stored legs when OSRM does not answer, so a driver can still move a time; only the departure is quoted, not a moved pin or promise. | 03 §4.3          |
