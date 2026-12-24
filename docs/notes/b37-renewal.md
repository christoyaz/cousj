# b37-renewal

B37 part 3b of 5 (the passenger's weekly seat): the standing seats renew when the repeating trip's next occurrence is made.

## CHANGELOG

### Added

- B37: a passenger's weekly seat now gives them a confirmed booking on each new occurrence of the repeating trip, with their pickup on the route and an in-app notice, and seats made after an occurrence already exists are filled in by the next hourly run.

## AI-USAGE

| Date            | Step | What was done                                                                                                              |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): private.renew_series_bookings, materialise_series re-created with the renewal and its locks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full                    |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude: the renewal runs inside private.materialise_series (new occurrence, then a catch-up over the series' earlier scheduled occurrences), skips a week silently for an inactive passenger, a block (the seat stays and its policy hides it, so nothing shows the block), no free seat, an overlap, or an existing booking in any status (an "only this day" cancel stays cancelled), and leaves the route stale for B15's recompute as a stop removal does. Departs from 03 §3.6: no notice of a skipped week yet (a new notification kind and app text, owed), no price or hold (X6), and a block no longer ends the standing seat. materialise_series takes the driver's and the standing passengers' user locks in one ascending pass. Round 1 pending. | docs/design/03-domain-logic.md §3.6 |
