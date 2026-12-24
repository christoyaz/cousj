# b19-guard-followups

The console's route guard and shell, finished after the console deep check of Thu 24 Dec 2026 (B19 part 7).

## CHANGELOG

### Changed

- B19 part 7: a read the server refuses with `mfa_required` sends the member to the code page (`/mfa`) and keeps
  the session (06 §4.2 step 6); a page that fails to load (an old chunk after a deploy, a dropped connection)
  shows the console's own sentence and a Reload button inside the shell instead of the router's developer
  screen; each page names itself in the window title; the "Stay signed in" button gives focus back to the field
  the person was in; a sidebar count that failed to load is marked unknown instead of looking like an empty queue;
  the two contest reads now carry the server's code, so an expired sign-in there ends the session too.

## AI-USAGE

| Date            | Step | What was done                                                                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B19  | Cloud thread (Claude Sonnet): console deep-check rows 12, 13, 23, 25 and 26 and the contest reads, test first (red, then green). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Ref     |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Thu 24 Dec 2026 | B19 | Decided by Claude (technical; B19 part 7). Only reads are watched for mfa_required, like reauth_required (06 §4.2 step 6 allows any RPC error). A write refused with it keeps its page until the shell re-reads the overview, which is refused too and leads to /mfa, so a reason typed in a dialog can be lost; the second factor is owed again, so that is accepted. The session timers also run on /mfa while a session has started, so an unattended tab sent there still times out, and the page's own redirect to /login keeps the reason. Accepted: the move to /mfa restarts the idle clock (the worst case is just under 30 minutes once); and if the /mfa page chunk itself fails to load, its error screen has no timers (the server still refuses every read that needs the second factor). The failed-load screen is the shell route's error element, drawn inside the shell, so the sidebar and Sign out stay in reach. The overview keeps the product name alone as its window title. | 06 §4.2 |
