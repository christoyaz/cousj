# b40-moderation-spec

DS-08's console half as a Playwright spec (`apps/console/e2e/moderation.spec.ts`, design 06 §13.3, demo script OQ-DS-2).

## CHANGELOG

### Added

- B40: a console end-to-end spec for the report decisions: the queue oldest first, Take, Warn with a reason and its Audit trail row, Dismiss, Escalate, an admin's Reopen and Ban button, a refused call shown as it came, and member text drawn inert with no coordinate on the page.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B40  | Cloud thread (Claude Sonnet): `moderation.spec` and the staff-API stand-in it runs on (DS-08). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full                    |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Tue 22 Dec 2026 | B40 | Decided by Claude: until the console's sign-in (PR 360) lands, `moderation.spec` answers the console's `rpc/*` calls from an in-memory stand-in (`e2e/fake-staff-api.ts`) through Playwright's routing, so it needs no sign-in and no local stack; it proves what the console sends and shows, not the server's rules (pgTAP does). Not covered yet and owed: Suspend, a Ban applied, Lift, and the sign-in itself (`auth.spec`); once PR 360 lands the spec may move to real staff personas. | apps/console/e2e/moderation.spec.ts |
