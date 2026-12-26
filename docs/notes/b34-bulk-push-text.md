# b34-bulk-push-text

B34 follow-up: a push for a bulk operation no longer names one trip's day and time.

## CHANGELOG

### Fixed

- B34: a push that stands for several trips (a series cancelled over many trips, one push per member) now shows the generic line, not the day and time of the first trip.

## AI-USAGE

| Date       | Step | What was done                                                                                                                                                |
| ---------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-26 | B34  | Cloud thread (Claude Sonnet): found the bulk push naming only the first trip, wrote the test first, the `bulk` outbox column, and the emit and claim change. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                      | Recorded in full                                |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Sat 26 Dec 2026 | B34 | Decided by Claude: a second event under one push key marks the outbox row `bulk` and its claim names no trip, rather than listing a prefix of push keys; a push for one event of an operation keeps its time. | docs/design/03-domain-logic.md §3.20 (as built) |
