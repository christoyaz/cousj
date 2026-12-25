# b36-route-retry-followup

B36 part 5c follow-up, from the PC manager's review of #1095: the retry job only knows that a wake was queued, never
what `trip-quote` answered, so a function that always refuses stayed unseen. When every `route-retry` run of the last
hour (at least five earlier runs) sent a wake and this one does too, the run records `backlog` (the wake is still
sent) and `ops-health` counts it as a failed run. It also shows while OSRM is down for an hour, and after a dataset
refresh with more than 20 trips (the sweep clears 20 a wake). The runbook and the API table name the job and the
caller. The proof of one real wake on staging is a check after the deploy (see the runbook), not code.

## CHANGELOG

### Changed

- B36: the route retry job flags a backlog when every run of the last hour sent a wake, so a recompute that never
  clears does not stay unseen.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B36  | Cloud thread (Claude Sonnet): backlog flag of the route retry job, runbook and td 06. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                       | Recorded in |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| Fri 25 Dec 2026 | B36 | Decided by Claude (technical): the retry job cannot see the function's answer, so a wake in each of the last five or more runs in 65 minutes is recorded as `backlog` (no new column; false alarms: OSRM down, a big refresh). | 03 §6       |
