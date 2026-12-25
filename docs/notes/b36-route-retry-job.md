# b36-route-retry-job

B36 part 5c, the retry job of trip-quote's recompute sweep (03 §6 `route-retry`, 04 §3.3.4): every ten minutes at
minute 8, `private.job_route_retry(now())` wakes `trip-quote` (signed wake, no member token) when
`private.recompute_candidates` names a trip, so a route left stale by a removed stop, or estimated by an OSRM outage,
turns fresh within minutes. `trip-quote` joins the wake's catalogue (`private.call_function`). The sweep itself is
part 5b, which must land first: until trip-quote knows the signed wake it answers it 401.

## CHANGELOG

### Added

- B36: a job wakes the route recompute every ten minutes while a future trip's route is stale or estimated, so a trip
  whose passenger left gets its route and times refreshed.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): route-retry job, trip-quote in the wake catalogue, pgTAP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                       | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): the retry job sends no wake while no trip needs a recompute; the 20-per-run work is trip-quote's, not the job's, as 03 §6 says. | 03 §6            |

## steps-status

```yaml
steps:
  B15:
    status: in-progress
    notes: 'The route-retry job is built (B36 part 5c). No edge-fetch-safe Semgrep rule, no routing log proof (PT-LOG-01). Graph built 24 Dec but not sent to staging.'
```
