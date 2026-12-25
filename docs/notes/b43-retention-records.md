# b43-retention-records

The nightly job deletes old notifications, settled contests and old marks (B43 part 7e). Reports, sanctions and the
consents of deleted members are `b43-retention-consents-reports`'s.

## CHANGELOG

### Added

- B43: old notifications, push tokens, settled contests and old marks are deleted on the schedule of the retention
  table.

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the notification and reliability steps of the job.                              |
| Thu 24 Dec 2026 | B43  | Claude Sonnet: put the trip data, records, reference and sign-in log steps on the consents and reports piece. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                              |     |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: a settled contest or a mark waits while a report or another contest on its trip is open; a withdrawn contest is dated from `updated_at`; once a contest is deleted the audit log page leaves out the rows and other admins' searches that name it. |     |
| Wed 23 Dec 2026 | B43 | Decided by the coordinator session (a technical call): one more fix round on the audit page. Another admin's search by id is listed only while the id is a report, contest, member, trip, booking or something else the trail names.                                  |     |
| Wed 23 Dec 2026 | B43 | Owed, low, from the last review: once this lands, another admin's search by the id of a campus or place that no audit row names, or of a sanction, is left out of the audit page (the searcher still sees it; nothing protected is shown).                            |     |
