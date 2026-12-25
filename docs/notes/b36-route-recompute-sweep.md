# b36-route-recompute-sweep

B36 part 5b, trip-quote's `recompute` sweep (03 §3.7 "Removing a stop", DL-2; 04 §3.3.4): on the signed internal wake the
function takes the trips `svc.recompute_candidates` names, quotes each one's route at its own departure with every
pickup kept at its promise, stores the quote and has `svc.apply_route_recompute` spend it. A request carrying
`x-internal-auth` is the wake or nothing (403 when it does not verify, never the member path). The wake itself
(`private.call_function` entry and the retry job) is part 5c.

## CHANGELOG

### Added

- B36: trip-quote recomputes the route of a trip whose passenger left, so it no longer stays stale (the retry job that
  wakes it follows).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): recompute computation and signed-wake sweep, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): an estimate is stored only over a `stale` route (over an `estimated` one it only bumps the version, over a `ready` one it would be a downgrade); the leg after a removed stop, or after a stop with no legs of its own (a renewed seat), is the straight line while OSRM is down; no new trip starts after 40 s of a wake. | 03 §4.3          |
