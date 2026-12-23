# b44-calendar-calls

The console's calendar calls (B44, the holiday half, database side).

## CHANGELOG

### Added

- B44: admin calls to list, save (with a dry run) and delete holidays and closures; a saved day cancels its empty
  trips and asks or cancels the booked ones.

## AI-USAGE

| Date            | Step | What was done                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): admin_list_holidays, admin_upsert_holiday, admin_delete_holiday, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |     |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (technical, easy to undo; B44 calendar calls). (1) 06 §9.8's signature (`p_holiday jsonb`) is built; 03 §4.12's flat one is aligned to it. (2) The date and campus of a row never change: delete and add instead. (3) A dry run needs no reason, since it is the preview shown before one is typed. (4) A one-off trip is an occurrence too (03 §3.1, §3.2); only `scheduled` or `boarding` trips that have not left are touched, and the driver of a cancelled one gets `trip.cancelled`. (5) One push per recipient per save (DL-17). (6) Trips are touched by a new row or a save with `p_cancel_booked`; an edit of the text touches none. (7) Without `p_cancel_booked`, a public or USJ day leaves alone the trips of a series that drives on holidays. (8) Deleting a row restores no cancelled trip, so that date of a series is not made again. (9) Known limit: a publish running during a save can still put a trip on the day, as one a second later may. (10) `holidays.created_by` is left null, since every member reads the table and the id would show who is staff; the audit row names the actor. (11) `source_url` is https only, as 06 R-6 asks of a link built from data. |     |
