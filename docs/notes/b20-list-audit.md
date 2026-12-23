# b20-list-audit

The database half of the console's Audit log page (B20; 06 §9.11).

Notes as built:

- `admin_list_audit` (admin with MFA): newest first, keyset on `(at, id)`, at most 50 rows; filters by Beirut date range (default 7 days, at most 366), actor, action prefix, entity and id. Migration `20261222610000_b20_list_audit.sql`.
- Each read writes `audit.view`. The migration appends the code to the catalogue as it stands when it runs.
- `81-audit-catalogue.test.sql` reads the functions' source: each console RPC writes its 06 §10 code, every admin RPC that may write is audited, and every catalogued action has a writer.
- Not here: page C11.

## CHANGELOG

### Added

- B20: admins can read the audit log (`admin_list_audit`), and each read is itself audited.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B20  | Cloud thread (Claude Sonnet): `admin_list_audit`, its pgTAP and the catalogue coverage test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                       | Recorded in full                                        |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Wed 23 Dec 2026 | B20 | Decided by Claude: `admin_list_audit` writes `audit.view` (08 says the read is audited; 06 §10 showed none, and is corrected).                                                                                                                                                                                                                 | `supabase/migrations/20261222610000_b20_list_audit.sql` |
| Wed 23 Dec 2026 | B20 | Decided by Claude: an admin who is a party does not get the rows about their own report, contest or block cancellation, and sees a decision about them without actor, reason or diff (06 R-11, as `admin_get_user`). A booking pseudonymised after 12 months names nobody, so its block cancellation is hidden from every admin (fail closed). | 06 §9.11                                                |
