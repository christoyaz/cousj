# b47-signout-provider

B47: the app's Sign out now ends the test server's own sign-in session (05 §6.1 Sign-out; 08 §5.7).

## CHANGELOG

### Fixed

- On the test server, Sign out opens Keycloak's logout page, so another persona can sign in on the same
  phone.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the app's Sign out opens the test logout page. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B47 | Decided by Claude, carrying out the student's rule of Sat 28 Nov ("B on test server only"): the logout page opens after the phone is signed out; with no network the phone signs out and no page opens. Microsoft Entra stays app-only. | 05 §6.1          |
| Thu 24 Dec 2026 | B47 | Decided by the coordinator: "Sign out everywhere" is not built (the student's answer of Thu 26 Nov stands), and the lines of design 08 that promised it are taken out.                                                                  | 08 §5.7          |
