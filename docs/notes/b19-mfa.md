# b19-mfa

The console's `/mfa` page and the AuthProvider's two MFA calls (B19 part 4d).

## CHANGELOG

### Added

- B19 part 4d: the console's `/mfa` page. A staff member who owes a second factor enrols a TOTP authenticator (QR code,
  or the key for manual entry) or answers the one they have, and the staff session then starts. The AuthProvider gains
  `beginMfa` and `verifyMfa`.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B19  | Cloud thread (Claude Sonnet): the MFA page, the AuthProvider's two MFA calls, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B19 | Decided by Claude (technical; B19 part 4d). The MFA page asks `listFactors()` (the TOTP factors of `all`) rather than whoami's `mfa.enrolled` which factor to use: a verified one is answered, otherwise unverified ones are removed and a new one is enrolled with the friendly name "CoUSJ console". The TOTP secret lives only in the page's state and is dropped once the code is accepted; the QR image is drawn only when it is a `data:image/` URL. | 06 §4.5          |
