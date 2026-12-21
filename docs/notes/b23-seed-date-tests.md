# b23-seed-date-tests

The nightly of Sun 20 and Mon 21 Dec 2026 failed in `tools/seed/seed.int.test.ts`; the seed and the job were right, the test's date handling was not.

Notes as built:

- Cause 1 (DS-02 and IE2, `mondays`): Karim's trip today departs 220 s after the reset and is dated that day, so on a reset made on a Monday (or at 23:58, when it departs after midnight) it is a scheduled Monday trip to a campus. By design: T1 and T2 never fall on a Monday and the series run Tuesday to Friday. The tests now leave that one trip out (`id <> TODAY`); a unit test pins that it is the only Monday trip, and only on a Monday reset.
- Cause 2 (IE2, `made`): the test asked for more than 10 series trips. The job's horizon is 7 days and USJ's break (24 Dec to 3 Jan) is a holiday at every campus, so from Sun 20 Dec the job skips the break days, and T1 and T2 take Karim's Tuesday and Wednesday. The test now holds for any reset day: each (series, day) due in the horizon, read from the series rows, is a trip, a holiday skip or a conflict skip, none is lost, none is made on a holiday, and every conflict skip is explained by a driver's own trip that day.
- Regression: the int test runs both checks for the next 14 days (each weekday twice) and for 21 Dec to 10 Jan, at 04:55, 13:55 and 23:58 Beirut time (instants ahead of the database's clock only, since the seed's other parts read it). A reset inside the break leaves a demo with few or no repeating trips (nothing made from 24 Dec to 3 Jan): correct for the job, worth knowing for a demo run in those days.

## CHANGELOG

### Fixed

- B23: the nightly seed test no longer fails on a reset made on a Monday or in the 24 Dec to 3 Jan break; it checks every weekday and the days around the break.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B23  | Cloud thread (Claude Sonnet): found why the nightly seed test failed (the Monday trip today, the break), reproduced it on a local stack, fixed the test's dates. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                          | Recorded in full                              |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Mon 21 Dec 2026 | B23 | Decided by Claude: the seed and the job stay as they are; the tests hold for any reset day (due dates read from the series rows; Karim's trip today is not a DS-02 Monday). A demo reset inside the break shows few repeating trips, left to the student to know. | `tools/seed/seed.int.test.ts`, `seed.test.ts` |
