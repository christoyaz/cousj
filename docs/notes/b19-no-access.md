# b19-no-access

The console's `/no-access` page (B19 part 4c).

## CHANGELOG

### Added

- B19 part 4c: the console's `/no-access` page. A signed-in member who is not staff, or whose staff access is paused
  while the account is restricted, sees one of two fixed sentences and a Sign out button that ends the session in
  this tab and returns to `/login`.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B19  | Cloud thread (Claude Sonnet): the no-access page, its route, its three strings (tests first). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B19 | Decided by Claude (technical; B19 part 4c). `/no-access` reads `?cause=` only to choose between its two fixed sentences (anything else reads as "not staff"); nothing from the address is printed. Sign out ends the session in this tab, then goes to `/login?reason=denied`; it waits at most the staff-call limit (10 s) for the server, so a server that never answers does not hold the member on the page. This Sign out is local only: the IdP end-session redirect of 06 §4.4 comes with the top-bar Sign out in the route-guard part.                                           | 06 §4.2, §4.6    |
| Wed 23 Dec 2026 | B19 | Decided by the PC manager on the student's delegation (the student told them at 18:09Z on 23 Dec to decide from the project's goals). PR #706 and the rest of B19 (the MFA page, the no-access page, the sign-out timers) land on the critical bar (two review rounds, `/security-review`, a critique on the head, `ci-ok` green, and a short plain summary to the PC manager) with no wait for the student's line-by-line read. S0-146 (17 Oct 2026) ended the student's reading of pull requests and S0-163 amended the old line of 08 §23.1; the read of #360 was a one-time request. | 08 §23.1         |
