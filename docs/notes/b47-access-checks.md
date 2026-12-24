# b47-access-checks

Two access checks tightened after a review of who may read and do what.

## CHANGELOG

### Security

- B47: two access checks tightened (a driver's reads of trip stops; who may decide a contest).

## AI-USAGE

| Date            | Step | What was done                                                                                                            |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B47  | Cloud thread (Claude Sonnet, Sonnet and Opus reviewers): access review of tables, grants and RPCs; two checks tightened. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B47 | Decided by Claude (security; it only tightens). (1) 02 DM-7 and §6.4.3: once a seat is no longer driven to (stop removed, or the trip past `in_progress`), the driver reads no stop of a member a block separates them from, and no route line that still runs through it. A stop whose rider deleted their account is treated the same way. While such a leg or line would place that stop, the driver's direct table read gives no stop at all. A running trip keeps every live stop, since 08 §6.6 cancels only "shared future bookings". (2) 06 R-11: a moderator does not decide a contest that involves a staff member; an admin does. Riders of a trip-level late-arrival contest are not its subject (the mark and notice are the driver's), so a staff rider does not make it an admin's. | This row         |
