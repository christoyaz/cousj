# b36-edit-quote-gap-leg

B36 follow-up to part 3c (trip-quote mode `edit`, 04 §3.7): with OSRM down, the member edit quote used the stored leg of
every stop, but `private.release_booking` only marks a removed pickup, so the live seqs can have a gap and the stored
leg of the stop after it may have been measured from the removed stop. That leg is now the straight line (the
recompute's quote, its own change, will do the same); an edit that was committed keeps the gap but rewrites its legs, so
this can swap a good leg for the line while OSRM is down (an estimate, flagged `estimated`); a contiguous leg keeps its stored value and nothing changes with OSRM up. The edit quote's stored `detour_m` and `detour_s` are still measured against the stored route total, which can count a removed stop; nothing reads them for an edit (update_trip_core, the time fields and prices use the route, the times and the stops), so they are left alone.

## CHANGELOG

### Fixed

- B36: with the route server down, a driver's quote for a new departure no longer reuses a leg that was measured from a
  passenger's pickup that has since been removed.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): edit quote leg after a removed stop, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): the older edit-mode fault (a stored leg after a removed stop used with OSRM down) is fixed in its own change, not folded into the recompute sweep; the recompute change takes the same rule. | 04 §3.7          |
