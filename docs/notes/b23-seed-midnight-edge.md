# b23-seed-midnight-edge

The seed's integration test reads today's trip weekday from the trip, not from the reset instant (found by a date sweep of the tests before the Christmas break).

Notes as built:

- Proof run (local stack, Tue 21 Dec 2026, the VM clock set per run, then put back): the whole pgTAP suite (295 files, 13,866 tests) and `seed/seed.int.test.ts` at 23 instants: noon UTC on each day from Mon 21 Dec to Mon 4 Jan (every weekday, the whole break of 24 Dec to 3 Jan, the New Year), 21:57:30 UTC (23:57 Beirut) on Mon 21, Wed 23, Thu 24, Sun 27, Thu 31 Dec and Sun 3 Jan, and 00:30 UTC on Mon 28 Dec and Mon 4 Jan, each after a database reset. The pgTAP suite and `pnpm -r test` (unit tests of every package, 6 instants: Tue 22, Thu 24, Sun 27 at 21:57, Mon 28 at 22:30, Sat 2 Jan, Mon 4 Jan at 00:30) passed at every instant. Not run under a moved clock: `functions:test`, `idp:test` and the other integration tests (a read of their code found only deadlines and timings in `Date.now()`, no weekday or date).
- Cause: three assertions of `seed.int.test.ts` took the weekday of the reset instant as the weekday of today's trip. Today's trip leaves 220 s after the reset, so for a reset in the last 220 s of a Sunday or a Monday (Beirut) it leaves on the next day: the test expected 1 Monday trip for Karim on Sunday evenings, and 0 on Monday evenings, wrongly. The seed (`beirutDate(departure)`) and the job were right.
- Fix, in the test only: `todayLeavesOnMonday` reads the weekday from `demoPlan(reset)`'s own TODAY trip. The 28-day sweep also resets at 23:58 Beirut each day, so Sunday and Monday evenings are tried; it was red before the fix on every Sunday and Monday evening (for example `mondays=0, wanted 1` for Mon 21 Dec 21:58Z and `mondays=1, wanted 0` for Sun 27 Dec 21:58Z) and is green after. Nothing is weakened: the checks are the same, with the right weekday.
- For the demo: a reset in the last four minutes of a Beirut Monday gives Karim today's trip on Tuesday; harmless, and DS-02 is unchanged.

## CHANGELOG

### Fixed

- B23: the demo seed's integration test finds today's trip weekday from the trip itself, so a reset just before Beirut midnight on a Sunday or Monday no longer fails it; the 28-day sweep includes a 23:58 reset.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B23  | Cloud thread (Claude Sonnet): ran the pgTAP, seed and unit tests under 23 clock settings across the Christmas break, found the midnight-edge weekday fault in the seed test, fixed it. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                | Recorded in full              |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Mon 21 Dec 2026 | B23 | Decided by Claude: the weekday of today's trip comes from the trip's own departure (220 s after the reset), fixed in the test, not in the seed; no other date-dependent test was found. | `tools/seed/seed.int.test.ts` |
