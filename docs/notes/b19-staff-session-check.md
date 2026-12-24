# b19-staff-session-check

The staff guard reads the live session and the second factor, not only the token.

## CHANGELOG

### Security

- B19: a console call is refused once the staff member's session has ended or their authenticator is removed.

## AI-USAGE

| Date            | Step | What was done                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B19  | Cloud thread (Claude Sonnet, with an Opus review agent): deep check of sign-in; two staff guard checks, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B19 | Decided by Claude: `require_staff` also asks for the token's live session and, where MFA is on, a verified TOTP factor. Members' step-up is unchanged, so a retried deletion request still answers. | 06 §4.5          |
