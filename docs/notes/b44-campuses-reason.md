# b44-campuses-reason

C07's known low: a staff reason holding an e-mail, a phone number, a coordinate or a token now gets
`invalid_input` {field `reason`, rule `personal_data`} from `private.require_reason`, for every staff RPC that takes
a reason. Before, only the `audit_log` CHECK caught it, as a raw 23514. Proven by
`supabase/tests/rpc/require_reason.test.sql`. The reason dialog now says what to leave out (`ReasonDialog.test.tsx`).
The schemas test also gains the 1.5 sort case owed since C07 part 4a.

## CHANGELOG

### Fixed

- A staff reason that holds personal data is refused with a coded error instead of a database error.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the personal-data check on staff reasons. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                           | Recorded in full         |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Wed 23 Dec 2026 | B44 | (Claude, B44 lane) A reason with personal data is refused as `invalid_input` {`reason`, `personal_data`}, not a new error code. The rule is the audit log's own `private.no_personal_data`. Its gaps (a number written 03/123456, 7-digit numbers, 2-decimal coordinates) are older and stay open. | migration 20261225332200 |
