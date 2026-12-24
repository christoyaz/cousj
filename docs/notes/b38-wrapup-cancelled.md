# b38-wrapup-cancelled

B38, trip day fault 10, server part (`audits/screens-trip-day-24dec.md`): a passenger marked absent who then saw the driver interrupt the trip could not reach the contest, because `get_trip_wrap_up` refused every `cancelled` trip while `open_contest` has no status check and the window runs 24 h.

Notes as built:

- `get_trip_wrap_up` (migration `20261223840000_b38_wrapup_cancelled.sql`, draft version, renumbered at landing) answers a `cancelled` trip only for seats that carry a `no_show` mark in `reliability_events`, to the driver (those seats, with each rider) or to the passenger of that seat (their own). A cancelled trip with no such seat visible to the caller stays `invalid_state`. A seat the interruption cancelled is not read (`not_found`, as before); a seat under a system dispute without a mark is not read either. Blocks still hide both ways (DM-7). Every other state is unchanged; no new grant, no new column, no matrix cell changes.
- Design 03 §3.12's row and 05 M40's as-built lines say so.
- Proof: `supabase/tests/database/89-wrapup-cancelled.test.sql` (13 cases; red before the migration, record `lanes/B38-day/red-wrapup-cancelled.txt`). `pnpm db:test` on a freshly reset local database: 357 files, 15697 tests, PASS.
- Not in this part: the app still shows no wrap-up sheet for a cancelled trip (`opensWrapUp` / `WrapUpHost`); that is the client part, a separate pull request.

## CHANGELOG

### Fixed

- Trip day: a passenger marked absent can still reach the contest after the driver interrupts the trip (server part).

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): `get_trip_wrap_up` answers an interrupted trip's marks. |
