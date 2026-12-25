# b23-reset-key

The host half of the nightly demo reset (design 09 §5.7): `demo-reset.sh allow-key` lets a second SSH key run
`demo-reset.sh reset` and nothing else. `bootstrap-host.sh` keeps that line on a re-run, and `host-audit.sh` accepts
its sudo rule beside `deploy.sh` and the log search's. Not built here: the workflow that uses the key.

## CHANGELOG

### Added

- B23: a second, reset-only SSH key can be put on the staging host (`demo-reset.sh allow-key`).

## AI-USAGE

| Date            | Step | What was done                                                                                                         |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the nightly reset key's host half, tests first on a stub host, reviewed by Claude Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full                       |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Thu 24 Dec 2026 | B23 | Decided by Claude (technical): the reset key is a second line of the `deploy` account with its own forced command and a sudo rule for `demo-reset.sh reset` alone, installed by a mode of `demo-reset.sh` (no bootstrap re-run on a live host). `host-audit.sh` accepts that rule beside `deploy.sh` and the log search's, any or both. The student said yes to the reset-only key on Thu 24 Dec; and to both audit rules (the log search's and the reset's) on Fri 25 Dec. | 09 §5.7; `docs/runbooks/demo-reset.md` |
