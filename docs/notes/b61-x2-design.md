# b61-x2-design

X2's design pass. Documents only; nothing of X2 is built and `traffic.provider` stays `none`.

## CHANGELOG

### Changed

- B61: design pass for the traffic provider (X2): corrections and build parts.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B61  | Cloud thread (Claude Sonnet): X2 design pass; critique by Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                     | Recorded in full                  |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Thu 24 Dec 2026 | B61 | Decided by Claude (technical). Proposed corrections: the key's presence reaches the console through `ops-health`; the insertion limit is per trip; the budget check reserves its row under a lock. Built only after S-TRF-1. | docs/design/extras/B61-traffic.md |
