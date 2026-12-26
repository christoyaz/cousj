# b36-route-recompute-db

B36 part 5a, the database side of trip-quote's `recompute` mode (03 §3.7 "Removing a stop", DL-2, DL-3): a stop removal
leaves the route stale and nothing turned it fresh. `svc.store_recompute_quote` stores the recompute quote of a
scheduled or boarding trip (the shape rules of the edit quote, now one shared `private.store_trip_quote`) and
`svc.apply_route_recompute` spends it: only on an unchanged route version, never planning a pickup before its promise
and never past it by more than the notify threshold. The mode in trip-quote (part 5b) and the emitter with the
route-retry job (part 5c) follow.

Answers of `svc.apply_route_recompute` when nothing is applied: `trip_not_open`, `stale`, `expired`, `estimate_over_estimate`, `origin`, `stops`, `pickup_earlier`, `promise_later`, `overlap`.

## CHANGELOG

### Added

- B36: the database can apply a recomputed route to a trip after a passenger's stop was removed (the Edge Function and
  the retry job follow).

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): recompute quote store and apply, shared quote validator, pgTAP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): a recompute that would move a pending pickup past its promise by more than the notify threshold is not applied (the route stays stale for the driver's own edit), because DL-3's notice and free cancel live in `update_trip`; a trip under way is not recomputed.                           | 03 §3.7          |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): a recompute never grows a from-campus trip's window into another of the driver's trips or seats (DL-18, `overlap`); a recompute that plans the campus arrival after the promise is applied without an acknowledgement, since the driver did not choose it (DL-2 and DL-3 guard the pickups). | 03 §3.7          |
