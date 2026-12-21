# b23-seed-date-tests

The seed's integration test no longer assumes what only some days give (the nightly of 20 and 21 Dec 2026 was red).

Notes as built:

- Cause (reproduced on the real date, Mon 21 Dec 2026, on a local stack): two assertions of `seed.int.test.ts` held only on some days. (1) "Karim has no Monday trip" counted today's trip, which departs 220 s after the reset and is Karim's: on a Monday (Beirut) it is a Monday trip by design, so the count was 1. (2) "more than 10 series trips made" ignored the holiday break: from 20 Dec the 7-day horizon reaches 24 Dec to 3 Jan, and the job rightly skips those dates (`holiday_skip`, 03 §3.2), so a reset on Mon 21 Dec makes 6 trips and one from the evening of 23 Dec to the morning of 28 Dec makes none, and the job also leaves the Karim return time empty then (the test now reads it only when his return trips were made). The seed and the job were right; the test was not date-aware.
- Not weakened: the Monday check now reads exactly 1 on a Monday and 0 otherwise, and 0 whatever the day once today's trip is left out; the series check accounts for every candidate date of the job's window (made, `holiday_skip` on a holiday, or `conflict_skip` where the driver has a live trip or seat that overlaps the occurrence's window (`private.user_has_overlap`); none lost, none made on a holiday), and keeps the old floor of more than 10 trips on a horizon with no holiday.
- Regression tests: `seed.int.test.ts` seeds and runs the job for a reset on each of the next 28 days, at 06:00 and 21:00 Beirut (so every weekday, and the break while it is ahead); `seed.test.ts` plans every day from 14 Dec to 10 Jan (the days around Christmas and New Year included) and checks Karim's Monday trips, and that `supabase/seed.sql` holds a holiday row for each day from 24 Dec to 3 Jan. A reset in the past cannot be tried against a live database (its own `now()` closes the request windows), so the int sweep starts today.
- For the demo: a reset from the evening of 23 Dec to the morning of 28 Dec 2026 makes no series trip (every candidate date is a holiday); one from the evening of 28 Dec makes a few, and one on or after 4 Jan a normal week. A reset on a Monday gives Karim today's trip, a Monday trip; DS-02 (his Monday commute) publishes the Monday after, so a rehearsal on a Monday morning before 07:25 would meet it: avoid that day for the rehearsal, or say so in the script (not changed here, a demo-script call).

## CHANGELOG

### Fixed

- B23: the demo seed's integration test is date-aware (today's Monday trip, the Christmas break), with a 28-day sweep and a plan test for the weeks around the break; the red nightly of 20 and 21 Dec is fixed.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mon 21 Dec 2026 | B23  | Cloud thread (Claude Sonnet): found why the nightly seed test failed on 20 and 21 Dec, reproduced it on a local stack, made the test date-aware. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                        | Recorded in full                              |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Mon 21 Dec 2026 | B23 | Decided by Claude: the date-dependent assertions of the seed test are fixed in the test, not in the seed or the job (both behave as designed: today's trip is a Monday trip on a Monday; holidays are skipped). The demo script is not changed. | `tools/seed/seed.int.test.ts`, `seed.test.ts` |
