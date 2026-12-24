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

| Date            | Id  | Decision                                                                                                                                                                                                                                                                  | Recorded in full                  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Thu 24 Dec 2026 | B61 | Decided by Claude (technical). Proposed corrections: `trip-quote` answers the T-15 call; it records that the key is set; limits use the rate counters; the budget check reserves its row under a lock. Mapbox's terms are the student's question (X2-a) before any of it. | docs/design/extras/B61-traffic.md |
