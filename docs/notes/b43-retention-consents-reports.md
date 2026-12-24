# b43-retention-consents-reports

The nightly job deletes the consents of deleted members, and old closed reports and ended sanctions (B43).

**At landing:** `20261224217000_b43_retention_reports.sql` re-creates `public.admin_get_user`,
`public.admin_list_audit`, `public.admin_entity_audit` and `public.admin_get_report` from main as it was on 24 Dec
2026, and both files re-create `private.job_privacy_retention`. If a later text of one of them lands first, rebuild
from it (`step/b40-reason-chain` adds `reason_code` to `admin_get_user`'s sanctions).

Design 08 §23 (B43's retention jobs): met by nightly `private` jobs that no client role can execute, staff pages that withhold
what can no longer be checked for a party (pgTAP `90`), and an append-only guard lifted only inside the job.

## CHANGELOG

### Added

- B43: closed reports with their evidence, ended sanctions and the consents of deleted members are deleted 12 months
  on; the staff pages then withhold what they can no longer check for a party.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Cloud thread (Claude Sonnet): cut the consents and reports steps of the nightly job out. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B43 | Decided by Claude: a closed report waits while its trip has an open contest or its held chat exists; a sanction waits while an open report names it; lifts go with their sanction. Once a report is deleted, the member page, the audit page and a report's audit rows withhold the decisions that closed it, so a party never learns them; whoever made a decision still reads it, so a standing ban's reason after its report is deleted is visible only to the admin who gave it (this affects lift decisions). "Who accessed my data" lists staff reads of a filed report only while the report is kept. `moderation.involved_report_days` is at most 365. |     |
| Thu 24 Dec 2026 | B43 | Decided by Claude: a report kept past its 12 months shows its resolution reason only to whoever closed it, since the other reports of that decision, and a warning's own row, may be gone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |     |
| Thu 24 Dec 2026 | B43 | Decided by Claude: the consents of a deleted member are dated by the audit row `account.deleted`. No audit row, or an account or profile still there, means nothing is deleted. A later purge of `audit_log` must keep that row while the member still has consents.                                                                                                                                                                                                                                                                                                                                                                                           |     |
