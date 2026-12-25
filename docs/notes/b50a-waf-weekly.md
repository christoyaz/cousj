# b50a-waf-weekly

The weekly job that sends the test suites through the test WAF (B50a).

## CHANGELOG

### Added

- B50a: every week the automatic tests run through the test firewall, and what it would have blocked is kept.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50a | Cloud thread (Claude Sonnet): waf-lane.yml and its report, run first in the thread's VM. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                              | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B50a | Decided by Claude: waf-lane is its own workflow (Saturday 13:17 UTC) on the runner's local stack, not on the waf-* staging names, which do not exist yet; Android, console Playwright and k6 are left out until then. | design 01 §7.4   |
| Thu 24 Dec 2026 | B50a | Decided by Claude: in detection mode the run fails on a suite or lane case failing, or on a report that shows the WAF saw nothing; a would-block event alone fails nothing before B99.                                | design 09 §5.4   |
| Thu 24 Dec 2026 | B50a | Decided by Claude: PT-AUTHZ-01 asks `/graphql/v1` of the stack itself, not through an edge, which forwards no such path and would answer for it; the assertion is unchanged.                                          | 08 §25.4         |
