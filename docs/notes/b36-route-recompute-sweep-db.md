# b36-route-recompute-sweep-db

B36 part 5b, the read side of trip-quote's `recompute` sweep (03 §3.7, 04 §3.3.4): `svc.recompute_context` gives the
computation a scheduled or boarding trip's stops at its own departure (the edit context, now one shared
`private.trip_quote_context`) with its driver and route status; `svc.recompute_candidates` names the trips whose route
needs one (stale, estimated, or made on an older OSRM dataset), at most 20 a call. The Edge Function's mode and the
retry job follow.

## CHANGELOG

### Added

- B36: the database can name the trips whose route needs a recompute and give the computation their stops (the Edge
  Function and the retry job follow).

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): recompute context and candidates reads, shared context, pgTAP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): the recompute sweep takes at most 20 trips a call, soonest first, and never treats a dataset difference as work while the setting is `unset`.                                                                                                               | 03 §4.3          |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): a recompute quote already stored for a trip's current route holds the trip back 30 minutes (the apply dropped it, the same inputs give the same answer), except a straight-line fallback quote, which does not (OSRM's return changes the answer, 04 §3.7). | 03 §4.3          |
