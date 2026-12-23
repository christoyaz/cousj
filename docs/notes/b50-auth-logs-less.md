# b50-auth-logs-less

B50: Auth logs less at sign-in. The staging stack sets `GOTRUE_LOG_LEVEL=warn` (design 01 §12, amended), `compose-guard`
refuses an Auth service whose level is not `warn` or `error`, and a live test on the local stack proves that at `warn` a
session refresh puts neither the member's name nor e-mail in the container log while the database's own audit rows
(`auth.audit_log_entries`) are still written. The same refresh on the local CLI's Auth container is the control that
does log at `info`. The deploy (compose change) follows the usual host path and is the student's to approve.

## CHANGELOG

### Changed

- B50: the sign-in server logs less, so its container log holds no member names or e-mail addresses.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B50  | Cloud thread (Claude Sonnet): Auth log level, compose-guard rule, live proof, test. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B50 | Decided by Claude (technical): GoTrue runs at warn on staging; the local CLI container has no knob, so the local control stays at info and the proof runs a second container of the same image at warn. | 01 §12           |
