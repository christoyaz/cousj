# b40-report-warn

Warn, suspend and ban from the report page (B40; demo scene DS-08's "Take, then Warn").

Notes as built:

- The report page (`/reports/:id`) gets a section "Warn or suspend the member" under the Decide panel. It reuses `DecideControls` of the Sanctions page with this report as the one to close (`p_report_ids = [report id]`), so one call records the step and closes the report as `actioned` (`admin_apply_sanction`, 03 §3.17). No new RPC, no migration, no new typed call.
- It shows only while the server would take the step: a report in review (any staff), or an escalated one for an admin. It is hidden on an open report (Take first), a closed one and a report with no target, and the member is read only when it shows. The server still checks every rule (R-3, R-15); its refusal is shown as it came.
- The member is read with `admin_get_user` (audited as `user.view`) under the Sanctions page's own query key, so the two pages share one read. After a step the section says "Step recorded. This report is closed as actioned." and the report and the queue are read again; the controls do not come back for the closed report.
- Design 06 §9.3 lists Warn, Suspend and Ban as radios of one Decide list; as built they are a second section (the report's own list keeps Dismiss, Escalate and Reopen, which write no `moderation_actions` row). Same effect, two buttons' worth of clicks apart: Take, then Warn this member, the reason, Confirm warning.
- Still owed for DS-08 (a separate PR, DB plus page): the report's Audit trail block ("the warn appears in its Audit trail block", 06 §9.3 and the `AuditTrail` component, `admin_entity_audit`, step B20). Until then the warning shows in the page's Target history list after the report is read again.

## CHANGELOG

### Added

- B40: Warn, Suspend and Ban from the console's report page, closing the report as actioned.

## AI-USAGE

| Date            | Step | What was done                                                                                                       |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B40  | Cloud thread (Claude Sonnet): the report page's Warn or suspend section, from the Sanctions page's Decide controls. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                      | Recorded in full                                    |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Mon 21 Dec 2026 | B40 | Decided by Claude: Warn, Suspend and Ban sit in their own section under the report's Decide panel (the Sanctions page's controls, this report named) instead of joining its radio list; no new RPC is needed. | `apps/console/src/pages/reports/ReportSanction.tsx` |
