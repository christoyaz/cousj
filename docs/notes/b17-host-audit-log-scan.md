# B17 — the host audit allows the log search's sudo line

## CHANGELOG

### Changed

- B17: `host-audit.sh` accepts a second sudo rule for the `deploy` user, `log-scan.sh` with no argument, beside
  `deploy.sh`. Any other rule still fails.

## AI-USAGE

| Date            | Step | What                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B17  | Cloud thread (Claude Sonnet): the host audit's rule for the log search, tests first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                             | Recorded in full              |
| --------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Thu 24 Dec 2026 | B17-L2 | Proposed by Claude; the student said yes on Fri 25 Dec, since it changes a check: `deploy` may have exactly the `deploy.sh` rule, or that rule and `log-scan.sh ""`. | `infra/scripts/host-audit.sh` |
