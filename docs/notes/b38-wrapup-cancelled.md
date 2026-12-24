# b38-wrapup-cancelled

B38, trip day fault 10, server part (the trip day audit of 24 Dec 2026): a passenger marked absent who then saw the driver interrupt the trip could not reach the contest, because `get_trip_wrap_up` refused every `cancelled` trip while `open_contest` has no status check and the window runs 24 h.

Notes as built:

- `get_trip_wrap_up` (migration `20261225210000_b38_wrapup_cancelled.sql`, version taken at its database turn, 24 Dec 2026) answers a `cancelled` trip only for live seats that carry a `no_show` mark in `reliability_events`, to the driver (those seats, with each rider) or to the passenger of that seat (their own). A cancelled trip with no such seat visible to the caller stays `invalid_state`. A seat the interruption cancelled is not read (`not_found`, as before); a seat under a system dispute without a mark is not read either. Blocks still hide both ways (DM-7). Every other state is unchanged; no new grant, no new column, no matrix cell changes.
- Design 03 §4.7's row and 05 M40's as-built lines say so.
- Proof: `supabase/tests/database/89-wrapup-cancelled.test.sql` (23 cases; red before the migration, output in the pull request; mutants that drop the per-seat mark filter, let a passenger read every seat, or narrow the status list each turn it red). `pnpm db:test` on a freshly reset local database, with main merged in: PASS (373 files, 16104 tests, Thu 24 Dec 2026). Residual (low, no way to reach it today): the `kind = 'no_show'` condition of the gate is not pinned by a case of its own, because no other mark kind is written with a booking id on a live seat of an interrupted trip.
- Not in this part: the app still shows no wrap-up sheet for a cancelled trip (`opensWrapUp` / `WrapUpHost`); that is the client part, a separate pull request.

## CHANGELOG

### Fixed

- Trip day: the server now answers the wrap-up of an interrupted trip for its no-show-marked seats, so the contest stays reachable; the screen follows in a later change.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): `get_trip_wrap_up` answers an interrupted trip's marks. |
