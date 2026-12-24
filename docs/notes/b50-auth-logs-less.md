# b50-auth-logs-less

B50: Auth's log level. The staging stack sets `GOTRUE_LOG_LEVEL=error` (design 01 §12, amended), `compose-guard` refuses
an Auth service whose level is not a plain `error` (a tag, a repeated name or an entrypoint cannot hide another), and a
live test on the local stack checks the container log of a session refresh and of a refresh the hook refuses, at
`error`, while the database's own audit rows (`auth.audit_log_entries`) are still written. The local CLI's Auth
container, which has no knob for the level, is the control. At `warn` the second case failed (a refused refresh's
line holds the member's name), which is why the level is `error`. A known limit is recorded in 01 §12: an error answered
after the member is identified would still be logged. Nothing in the repository reads Auth's log lines; the runbook
says where a failed sign-in is found now. The deploy (compose change) follows the usual host path and is the student's
to approve.

## CHANGELOG

### Changed

- B50: the sign-in server's log level is set to error.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): Auth log level, compose-guard rule, live proof, test.   |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): review fixes, level raised to error, refused-case test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B50 | Decided by Claude (technical): GoTrue runs at error on staging, not warn, because a refused sign-in's line at warn still names the member (proved live); the local CLI container has no knob, so the local control stays at info and the proof runs a second container. | 01 §12           |
