# B16a — one more host audit check

## CHANGELOG

### Changed

- B16a: `host-audit.sh` also checks that the sudo settings for `deploy` are those of a stock Ubuntu 24.04.

## AI-USAGE

| Date            | Step | What                                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B16a | Cloud thread (Claude Sonnet, Opus reviewer): one more check in the host audit, tests first. |

## decisions-log

| Date            | Id      | Decision                                                                                                          | Recorded in full              |
| --------------- | ------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Fri 25 Dec 2026 | B16a-S1 | Decided by Claude: the audit accepts only the stock sudo settings, a list of what is allowed, not of what is not. | `infra/scripts/host-audit.sh` |
