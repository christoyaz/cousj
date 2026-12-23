# b20-entity-trails

## CHANGELOG

### Added

- The console's contest and member pages have their own Audit trail (B20).

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B20  | Cloud thread (Claude Sonnet): `admin_entity_audit` for contests and members, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                         |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B20 | Decided by Claude: In a member's audit trail, a deletion request is shown to admins only. A moderator also reads a contest's and a member's trail, not only a report's. No design asks moderators to learn of a deletion request; the other rows follow what the member page already shows them. | 06 §10 |
