# b20-console-signin-again

A console step refused because the sign-in or its second factor is too old now says how to go on (B20).

## CHANGELOG

### Fixed

- B20: in the staff console, a ban, lift, role change or setting refused because the authenticator code is owed again is answered inside the dialog, which keeps the reason; when the sign-in itself is too old, the dialog says to copy the text and offers to sign in again.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B20  | Cloud thread (Claude Sonnet, Opus reviewers): sign-in refusals in dialogs. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B20-N6 | A console dialog refused with mfa_required asks the existing authenticator in place; with reauth_required it keeps the text on screen, says it is not kept across a new sign-in and offers to sign out and sign in. No typed text is stored and no new-window sign-in is added for now. | this note        |
