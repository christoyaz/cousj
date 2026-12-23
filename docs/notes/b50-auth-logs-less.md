# b50-auth-logs-less

B50: Auth's log level. The staging stack sets `GOTRUE_LOG_LEVEL=warn` (design 01 §12, amended), `compose-guard` refuses
an Auth service whose level is not `warn` or `error`, and a live test on the local stack checks the container log of a
session refresh at `warn` while the database's own audit rows (`auth.audit_log_entries`) are still written. The local
CLI's Auth container, which has no knob for the level, is the control. The deploy (compose change) follows the usual
host path and is the student's to approve.

## CHANGELOG

### Changed

- B50: the sign-in server's log level is set to warn.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): Auth log level, compose-guard rule, live proof, test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): GoTrue runs at warn on staging; the local CLI container has no knob, so the local control stays at info and the proof runs a second container of the same image at warn. | 01 §12           |
