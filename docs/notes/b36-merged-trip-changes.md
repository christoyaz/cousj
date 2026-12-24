# b36-merged-trip-changes

B36 (DS-09, M32): the passenger reads every change since they last kept the seat, merged per field, not only the newest.

## CHANGELOG

### Fixed

- B36: a note or seats edit made after a departure edit no longer hides the departure move: the change sheet shows every change since the seat was last kept, merged.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): get_last_trip_change merges the unseen changes (migration, pgTAP, schema, docs). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Recorded in full                                               |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (coordinator's go, 23 Dec): `get_last_trip_change` returns, for a passenger, the changes from the one after `edit_seq_seen` to the last (the last alone when all are kept), among the rows the passenger could already read (seat live, change after the seat was confirmed). Per field: first old value to last new value, left out when it ends where it began (an empty list is a valid answer: the trip still changed); a pin's distance has no old value and the moves add up (an upper bound, never a coordinate). `change_id`, `edit_seq` and `created_at` are the last change's, so Keep my seat acknowledges the last edit. The driver still reads the last change alone. No table, grant or client change beyond the schema accepting an empty field list. | supabase/migrations/20261222740000_b36_merged_trip_changes.sql |
