# b37-renewal

B37 part 8e (the passenger's weekly seat): the standing seats renew when the repeating trip's next occurrence is made.

## CHANGELOG

### Added

- B37: a passenger's weekly seat now gives them a confirmed booking on each new occurrence of the repeating trip, with their pickup on the route and an in-app notice, and seats made after an occurrence already exists are filled in by the next hourly run.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B37  | Cloud thread (Claude Sonnet): private.renew_series_bookings; materialise_series and job_materialise_series re-created from main's newest texts with the renewal and its locks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full                    |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Fri 25 Dec 2026 | B37 | Decided by Claude: the renewal runs inside private.materialise_series (new occurrence, then a catch-up over the series' earlier scheduled occurrences) and skips a week silently for an inactive passenger, a block (the seat stays and its policy hides it), no free seat, an overlap or same need, an existing booking in any status (an "only this day" cancel stays cancelled) and an occurrence moved off the schedule. Departs from 03 §3.6 step 2: no notice of a skipped week for now, since one to the driver would show a suspension, a block or the passenger's other plans; the wording is owed to the student. No price or hold (X6); the route is left stale for the recompute. The user locks of the driver and the standing passengers are taken in one ascending pass (the job over all due series). Both functions are rebuilt from main's newest texts (20261224150000 and 20261225303000). | docs/design/03-domain-logic.md §3.6 |
