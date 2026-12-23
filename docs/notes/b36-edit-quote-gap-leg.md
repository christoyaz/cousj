# b36-edit-quote-gap-leg

B36 follow-up to part 3c (trip-quote mode `edit`, 04 §3.7): with OSRM down, the member edit quote used the stored leg of
every stop, but `private.release_booking` only marks a removed pickup, so the live seqs can have a gap and the stored
leg of the stop after it was measured from the removed stop. That leg is now the straight line, as the recompute's
quote already does; a contiguous leg keeps its stored value and nothing changes with OSRM up.

## CHANGELOG

### Fixed

- B36: with the route server down, a driver's quote for a new departure no longer reuses a leg that was measured from a
  passenger's pickup that has since been removed.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): edit quote leg after a removed stop, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (technical): the older edit-mode fault (a stored leg after a removed stop used with OSRM down) is fixed in its own change, not folded into the recompute sweep; both now use the straight line for it. | 04 §3.7          |
