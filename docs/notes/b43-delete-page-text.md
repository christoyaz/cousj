# b43-delete-page-text

B43: the words of the account-deletion web page, and the hand procedure for a request from someone without the app.

The page repeats what privacy notice v3 already says, says it is the competition version, and shows the address that
notice gives (read from the notice, so the two cannot differ). It stays in `www-pending/`, which no deploy copies,
until the Play listing starts. No function can record a deletion request without the member's own sign-in yet: a
host-only one, run by an operator, is decided and owed, and the runbook stops before that step until it exists.

What happens, when, and what stays are the notice's own paragraphs, read from it, so the page cannot say more than
the notice does.

Owed with the operator function: design 08 §20.11 still says an admin handles such a request, and so does
`docs/dg/07-console-and-static-pages.md`.

Before a store release: a real contact address replaces `privacy@demo.usj.test`.

## CHANGELOG

### Added

- B43: the text of the delete-account web page (not published yet) and the runbook for a request without the app.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B43  | Cloud thread (Claude Sonnet): delete-account page text and runbook, tested. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B43 | The delete-account page shows the privacy notice's address and repeats only what that notice says; a request without the app: install again, else write in; recording it will be a host-only function run by an operator, never a console button or a hand-written delete (PC manager for the student). | this note        |
| Sat 26 Dec 2026 | B43 | The page is written but stays unpublished until the Play listing starts (Claude).                                                                                                                                                                                                                       | this note        |
