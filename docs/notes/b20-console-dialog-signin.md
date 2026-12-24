# b20-console-dialog-signin

The report and campus dialogs act on an old sign-in or an owed authenticator code as the staff dialogs do (B20).

## CHANGELOG

### Fixed

- B20: in the staff console, a report decision, conversation view, message removal, campus or gate change refused for the sign-in now keeps its dialog and text and offers the code box or a new sign-in.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B20  | Cloud thread (Claude Sonnet, Opus reviewers): sign-in refusals, report, campus dialogs. |

## decisions-log

| Date            | Id       | Decision                                                                                                                                                                               | Recorded in full |
| --------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B20-N6-2 | The code box's real-browser case stands in only the first mfa_required answer: a signed-in session cannot be made to owe its code again from outside. The code and the retry are real. | this note        |
