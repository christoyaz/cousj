# b20-entity-audit

The database side of the console's Audit trail block (B20; demo scene DS-08's "the warn appears in its Audit trail block").

Notes as built:

- `public.admin_entity_audit(p_entity, p_entity_id)`: a moderator or an admin with MFA reads the 20 newest audit rows of one report, newest first, as `{action, actor, at, diff, reason}`. `actor` is null for the system and `{user_id, display_name}` otherwise; both are null when the actor has no profile (a deleted member), so no deleted member's id is shown as the actor (the `assigned_to` ids of a `report.assign` diff are staff ids and stay). No hash, row id, request id or entity leaves the audit table. It writes no audit row (06 §10 lists no code for it).
- Only the entity `report` is read for now; any other entity is `invalid_input` (rule `supported`). A contest, a vehicle or a member joins with its own page. A reporter or a target of the report gets `not_found`, as `admin_get_report` does.
- The trail leaves out `report.view` (one row per visit would fill the 20 rows). It holds the report's own rows (`report.create`, `assign`, `escalate`, `dismiss`, `reopen`) and the decisions that closed it. A sanction is audited against the member, not the report, so it is found through `moderation_actions.report_ids`: the audit row of the same kind by the same moderator with the same reason at the same transaction time, and the `moderation.lift` that names it in `diff.lifts_action_id`. Each RPC call is its own transaction, so two decisions never share a time.
- Not here: the typed call, its parser, the `AuditTrail` component and the report page block (the next part), `admin_list_audit` and page C11, the audit catalogue test.

## CHANGELOG

### Added

- B20: `admin_entity_audit`, the audit rows of one report for the console's Audit trail block.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B20  | Cloud thread (Claude Sonnet): `admin_entity_audit` for one report, its pgTAP file and matrix. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                        | Recorded in full                                          |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Mon 21 Dec 2026 | B20 | Decided by Claude: the report's Audit trail leaves out `report.view` and shows the sanctions that closed the report, found through `moderation_actions.report_ids`; only the entity `report` is read for now, the others join with their pages. | `supabase/migrations/20261222020000_b20_entity_audit.sql` |

## steps-status

```yaml
steps:
  B20:
    status: in-progress
    notes: 'part 1, admin_entity_audit for one report (DB); open: the typed call, AuditTrail and the report page block, admin_list_audit and page C11, the audit catalogue test'
```
