# b101-load-docs

B101, part 2f-4: the load test's runbook, its two evidence files and the ADR 0032 amendment for the staging signed-in reads. No code. The runs the evidence describes were made on 23 and 24 Dec 2026; nothing runs on staging from this part.

## CHANGELOG

### Added

- B101: the load-test runbook (local and staging signed-in reads, the stepped first-search run, Realtime and live runs), the evidence of the local runs of 23 Dec and the staging read runs of 24 Dec 2026, and the ADR 0032 amendment for the staging signed-in reads (Christo, 25 Dec 2026).

## AI-USAGE

| Date       | Step | What was done                                                                                                                                   |
| ---------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | B101 | Runbook, evidence files and ADR amendment ported from the old combined branch, corrected to ADR 0032 and to the limits of 25 Dec; read as docs. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                         | Recorded in full     |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Thu 25 Dec 2026 | B101 | Decided by the student (Christo, 07:51Z): the stepped run and the staging read runs cover signed-in reads, at most 20 fictitious members (never staff), reads only, stop above 1 % failures, token file deleted after the run, nothing runs before he confirms the quiet moment. | ADR 0032, Amendments |
