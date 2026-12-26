# b101-load-steps-evidence

B101: the evidence of the stepped first-search run on our staging host (26 Dec 2026), and the runbook's key-reading line fixed. Docs only; nothing runs.

## CHANGELOG

### Added

- B101: the evidence of the stepped first-search run on staging (55 searches, none failed; the client's times and the host's read-only figures), and the runbook's `read` line fixed for a key file without a final newline.

## AI-USAGE

| Date       | Step | What was done                                                                                                                                                                              |
| ---------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-26 | B101 | Ran the stepped first-search run on staging after the PC manager's go (tool output and their host figures), wrote its evidence file and fixed the runbook's `read -rs ... && export` line. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                 | Recorded in full                                   |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Sat 26 Dec 2026 | B101 | Decided by the student's PC manager (comment on pull request 1137, 09:00Z): the stepped run is enough for now; no larger run (option A) and no further staging run without a new reason. | evidence/load/2026-12-26-staging-stepped-search.md |
