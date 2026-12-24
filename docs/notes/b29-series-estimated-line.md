# b29-series-estimated-line

A weekly trip published with an estimated route is now found by search (found by the demo walk, DS-02 to DS-03).

## CHANGELOG

### Fixed

- B29: a weekly trip published with an estimated route is now found by passengers (its dates get the straight line).

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the demo walk found weekly estimated trips unsearchable; fixed. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                       | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B29 | Decided by Claude (technical, design 04 E6): an estimated weekly occurrence stores the straight line from its start to its end; the series row still stores none. Scheduled occurrences saved without a line are given it too. | this note        |
