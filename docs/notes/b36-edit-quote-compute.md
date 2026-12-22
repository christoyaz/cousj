# b36-edit-quote-compute

B36 part 3c, the computation of the driver's edit quote (DS-09), `supabase/functions/trip-quote/edit.ts`: given a
trip's live stops (`svc.edit_quote_context`) and a new departure, one OSRM call routes the stops in order (the trip's
stored legs when OSRM does not answer), `planStopTimes` runs the ETA chain from the new departure with no promise to
wait for, and the stored quote and the member-facing view are built (campus arrival, whether the old promise breaks and
by how much, each stop's shift). `readInsertContext` now delegates to `readTripContext(raw, withRequest, maxStops)` so
the edit reader can take six stops and no request; the insert and invite readers behave as before. Not here: the
handler's `edit` mode, which calls it (next part), the api-client call and the M30 fields. Nothing calls `edit.ts` yet. The tests that pin the stored shape, the view, the shifts, the line and the hash to exact values
(`edit-pins.test.ts`) come with the handler's part, which makes `edit.ts` reachable.

## CHANGELOG

### Added

- B36: the trip-quote function can compute a driver's edit quote (not yet reachable from the handler).

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): `edit.ts`, `readTripContext` and their tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude (technical): an edit quote waits for no promise (the pickups are promised again at their new times, 03 §3.8 step 4) and falls back to the trip's stored legs when OSRM does not answer, so a driver can still move a time; only the departure is quoted, not a moved pin or promise. | 03 §4.3          |
