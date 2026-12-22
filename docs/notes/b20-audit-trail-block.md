# b20-audit-trail-block

The page half of the console's Audit trail block (B20; demo scene DS-08: "the warn appears in its Audit trail block").

Notes as built:

- The report page (`/reports/:id`) closes its left column with an Audit trail block (`AuditTrail`, 06 §8.2): the 20 newest audit rows of the report, newest first, from `admin_entity_audit` (part 1, `b20-entity-audit`). Each row shows what happened (`console.audit.action.<code>`, the code itself for an action this build has no sentence for), who did it (a name, "System", or "Deleted member" for an actor with no profile), when (Beirut time) and the reason as plain text. The diff is not parsed and never reaches the page.
- It is read under the report's own key (`['report', id, 'audit']`), so Take, Release, Dismiss, Escalate, Reopen and Warn, which re-read `['report', id]`, re-read the trail too. A failed read shows the console's sentence in the block only and leaves the report on screen. The shared refresh re-reads the trail without waiting for it, so a slow trail never holds Take, Release or a refusal. A failed re-read keeps the rows already shown, as the page does for the report.
- New typed call `adminEntityAudit` (`@cousj/api-client`), parser `parseEntityAudit` (`@cousj/schemas`). Only the entity `report` is typed for now.
- Not here: `admin_list_audit` and page C11, the audit catalogue test, other entities (a contest, a vehicle, a member), a "show the diff" sheet.

## CHANGELOG

### Added

- B20: the Audit trail block on the console's report page.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B20  | Cloud thread (Claude Sonnet): the parser, typed call, `AuditTrail` and the report page's block. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                             | Recorded in full                             |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Tue 22 Dec 2026 | B20 | Decided by Claude: the Audit trail block shows action, actor, time and reason only; the diff is left out of the parsed row and the page (06 §9.11 keeps it for C11). | `apps/console/src/components/AuditTrail.tsx` |
