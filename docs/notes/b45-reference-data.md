# b45-reference-data

The console's faculty and legal-text calls (B45).

## CHANGELOG

### Added

- B45: admin calls to list and save faculties and to list and publish legal text versions. No text is published.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B45  | Cloud thread (Claude Sonnet): the faculty and legal-document calls, pgTAP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B45 | Decided by Claude: publishing a legal text takes a title (06 §10 had none); a charter or privacy notice always asks every member, the admin too, to accept again (02 §5.2); two read calls are added for the console; a faculty save has no stale-save check, as 06 §10 gives none; the audit diff writes a version's "@" as a space. | this row         |
| Thu 24 Dec 2026 | B45 | Decided by the student: the charter, the privacy notice and the live-location notice are published on staging for the demo with invented data, naming "CoUSJ student project (competition version)"; and members lose read access to `legal_documents.created_by`. A later change of meaning goes back to the student.                | 06 §10           |
