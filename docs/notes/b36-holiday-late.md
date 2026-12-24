# b36-holiday-late

No late mark for a driver's holiday cancel on a campus holiday (B36).

## CHANGELOG

### Fixed

- B36: a driver who cancels a trip, or removes a passenger, with the reason "holiday" on a holiday of the trip's campus is no longer marked late.

## AI-USAGE

| Date            | Step | What was done                                                         |
| --------------- | ---- | --------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the holiday exemption of a late cancel. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude: get_cancel_terms keeps saying a cancel under 12 h counts as late on a holiday, since it is asked before the reason is picked. The cancel itself is not late. | 03 §4.2          |
