# b36-route-retry-followup

B36 part 5c follow-up, from the PC manager's review of #1095: the retry job only knows that a wake was queued, never
what `trip-quote` answered, so a function that always refuses stayed unseen. A wake normally clears a stale route (an
estimate replaces it with OSRM down), so a route that has been stale for over an hour, with no recompute quote stored in the last hour, and is still woken for in
every run of the last hour (at least five earlier runs, each with `rows = 2`) is the sign: the run records `backlog` (the wake is still sent) and
`ops-health` counts it as a failed run. Estimated and old-dataset routes wait for OSRM and may stay candidates for as
long as it is missing (staging has no routing engine yet), so a wake for those only is `rows = 1` and never a backlog
(the first design counted every wake and would have kept `ops-health` red there). A stored recompute quote shows the
function answered (the apply may drop an estimate over a promise or an overlap), and a stop removed just now is not an
hour old, so neither is a backlog (the PC manager's review of the first version of this change). The runbook and the API table name the
job, its causes and its caller. The proof of one real wake on staging is a check after the deploy (runbook), not code.

## CHANGELOG

### Changed

- B36: the route retry job flags a backlog when a stale route is still woken for in every run of the last hour, so a
  wake that is refused does not stay unseen (it cannot see a function that fails after storing a quote).

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B36  | Cloud thread (Claude Sonnet): backlog flag of the route retry job, runbook and td 06. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                        | Recorded in |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Fri 25 Dec 2026 | B36 | Decided by Claude (technical): the retry job cannot see the function's answer, so a wake for a route that has been stale for over an hour, with no recompute quote stored in the last hour, in this run and in each of the five or more earlier runs of the last 65 minutes is recorded as `backlog` (`rows` 2; no new column; estimated routes never count, nor does a stop removed just now). | 03 §6       |
