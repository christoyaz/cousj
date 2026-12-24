# b43-retention-records

The nightly job deletes old notifications, closed cases and marks (B43 part 7e).

**At landing:** `20261225230000_b43_retention_records.sql` re-creates `public.admin_get_user` from main as it was on
24 Dec 2026, which has no `reason_code` in `sanctions`. `step/b40-reason-chain` adds it
(`20261224116000_b40_history_reason_code.sql`). If that lands first, rebuild this function from main's newest text,
keeping `reason_code`, its masking and its assertion; applied as written, this migration would drop them.

## CHANGELOG

### Added

- B43: old notifications, push tokens, closed reports, ended sanctions, settled contests and old marks are deleted on
  the schedule of the retention table.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the notification, moderation and reliability steps of the job. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: a closed report waits while its trip has an open contest or its held chat exists; a sanction waits while an open report names it; a settled contest or a mark waits while a report or another contest on its trip is open; after a sanction's report is deleted, `admin_get_user` withholds that sanction's actor and reason from every staff member, so a party to the report never learns them; the audit log page likewise leaves out rows naming a deleted report or contest and withholds a decision whose report or own row is gone; a withdrawn contest is dated from `updated_at`; lifts go with their sanction. |     |
| Wed 23 Dec 2026 | B43 | Decided by the coordinator session (a technical call): one more fix round on the audit page. Another admin's search by id is listed only while the id is a report, contest, member, trip, booking or something else the trail names.                                                                                                                                                                                                                                                                                                                                                                                                        |     |
| Wed 23 Dec 2026 | B43 | Owed, low, from the last review: once this lands, another admin's search by the id of a campus or place that no audit row names, or of a sanction, is left out of the audit page (the searcher still sees it; nothing protected is shown).                                                                                                                                                                                                                                                                                                                                                                                                  |     |
