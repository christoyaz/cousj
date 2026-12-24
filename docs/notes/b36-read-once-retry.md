# b36-read-once-retry

Reads that fail silently are read again twice (B36, the DS-09 walk's low finding).

## CHANGELOG

### Fixed

- B36: Home's campus map, Help's support address, the pin picker's common spots and recent points, and a cancelled
  seat's page come back after one failed read, which is tried again twice, a few seconds apart, instead of staying
  missing until the page is left.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): one shared retry hook and its four users, tests first, checked. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (technical; the student and the PC manager have not seen it): a silent failed read is tried again twice, 4 seconds apart, like the pickup code, and not with an error card: these are optional parts of their pages (a map, an address, two lists, a state), and a card would hide more than the fault costs. | This note        |
