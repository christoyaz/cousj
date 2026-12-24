# b24-first-run-second

The faults of the first run's second independent check of Thu 24 Dec 2026.

## CHANGELOG

### Fixed

- Opened with no network more than an hour after the last use, the app now opens on its saved state instead of "We can't reach CoUSJ right now."
- The sign-in page no longer stays busy for good when the server gives no answer after the browser closes, and it shows "You're offline." as soon as the app knows it is.
- "Before you drive" takes a member who was suspended, or who has newer terms to accept, to the page that says so.
- "Before you start" says why it did not move on when the network drops after Continue; it, "About you" and "Before you drive" show the offline strip.
- "About you" asks for a campus again when the member's home campus has closed, instead of saving the closed one.

## AI-USAGE

| Date            | Step | What was done                                                                                                            |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B24  | Cloud thread (Claude Opus): seven proven faults of the first run, sign-in and the cold start offline fixed, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                               | Recorded in full                                                                                                                 |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B24 | Decided by Claude: a session read that has not answered after the boot's 10 s counts as "offline with a session" only when the app's own connection check says offline; then the app opens on the saved account state. A refresh the server refuses later still signs the member out. With no saved state, or while online, it stays "We can't reach CoUSJ right now." | this note                                                                                                                        |
| Thu 24 Dec 2026 | B24 | Decided by Claude: the code exchange has 05 §9.1's 15 s limit at the request itself (`lib/exchange-limit.ts`): after 15 s, or when a newer exchange starts, the older request is aborted, so its answer reaches nothing and can never replace a newer session or remove a newer sign-in's verifier. Shown as offline; the member taps Sign in again.                   | A shared phone: auth-js takes no signal and stores whatever answers, so a late answer would otherwise sign in the member before. |
| Thu 24 Dec 2026 | B24 | Decided by Claude: `account_inactive` runs the boot gate again from "Before you drive" only. Doing it for every call was left out: a page that repeats a refused call on each gate answer could then loop, so it needs its own change.                                                                                                                                 | this note                                                                                                                        |
