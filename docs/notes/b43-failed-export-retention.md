# b43-failed-export-retention

B43 part 7 follow-up (design 02 §6.1.10, §10.1; 08 §20.7): the record of a failed export is kept 30 days (the student's decision of 23 Dec 2026).
`private.job_retention_exports` now also deletes a `failed` export's row 30 days after `requested_at` (a failed export has no `expires_at`).
A row still `requested` or `building` has no period and stays. Test `78-privacy-retention` changed in the part that expected a failed row to stay.

## CHANGELOG

### Changed

- B43: the nightly privacy-retention job deletes the record of a failed data export 30 days after it was asked for.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): failed-export records kept 30 days, retention job. |
