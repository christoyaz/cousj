# b36-insert-kept-leg

B36 follow-up, found while building the recompute sweep: with OSRM down, an insert or invite quote kept the stored leg
into a stop even when the stop before it had no legs of its own. A renewed seat's stop is inserted with none
(`private.renew_series_bookings`), so the stored leg of the stop after it was measured from the stop before the insertion
and the quote carried a wrong time into the ETA chain (a 600 s leg where the straight line is 696 s in the test).
`insertQuote`'s `keptLeg` now trusts a stored leg only when the seqs are contiguous and the stop before it is the origin or
has both legs, the rule `edit.ts` already had. What the estimate stores changes with it (the legs, the times, the totals, the detour); so does the detour when OSRM
finds no route through the current stops although a pin position routes (the same baseline). Nothing changes for a quote
whose legs all come from OSRM, and no migration or price is touched.
The `job_runs.rows` description in `docs/data-inventory.yaml` now says that for `route-retry` it is a code (0, 1 or 2).

## CHANGELOG

### Fixed

- B36: with the routing engine down, an insert or invite quote no longer keeps a stored leg that was measured from a
  different stop (the stop before it has no legs, as after a renewed weekly seat); it uses the straight line, as the
  edit and recompute quotes do.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B36  | Cloud thread (Claude Sonnet): stored-leg trust in the insert and invite quotes, job_runs.rows. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                               | Recorded in |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Fri 25 Dec 2026 | B36 | Decided by Claude (technical): the insert and invite quotes trust a stored leg only after the origin or a stop that has legs of its own, the rule of the edit quote; no migration, no change to how a quote is priced. | 04 §3.7     |
