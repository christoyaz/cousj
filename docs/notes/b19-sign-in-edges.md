## CHANGELOG

### Added

- B19: browser tests for the three edges of the console sign-in: the No access page (not staff, and a restricted account) with its Sign out, a wrong code on the two-step page followed by the right one, and a session that ends (the server's 8-hour limit, and 15 minutes without activity with the warning at 13).

## AI-USAGE

| Date            | Step | What was done                                                                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B19  | Wrote the sign-in edge browser tests on top of the B47 small tests; no product code changes. Ran them in Chromium against the built console. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                          | Ref                                      |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Thu 24 Dec 2026 | B19 | Decided by Claude (technical). The two-step test answers the code box of an existing factor only, so an authenticator key is never on the page and a failed check cannot save one into a page snapshot. The idle test moves the browser clock instead of waiting. | `apps/console/e2e/sign-in-edges.spec.ts` |
