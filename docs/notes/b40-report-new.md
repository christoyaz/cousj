# b40-report-new

Staff are told of a new report (B40).

## CHANGELOG

### Added

- B40: moderators and admins get a "New report to review" notice when a report is filed.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B40  | Cloud thread (Claude Sonnet): the staff.report_new trigger, its tests; Opus critic. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                          |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B40 | Decided by Claude: a report about a staff member sends staff.report_new to the other admins only, since a moderator cannot take or decide it (06 §5.3). The notice is sent by an insert trigger on reports; 06 §12's "one push per 10 minutes" is a fixed ten-minute window, with no digest text. |     |
