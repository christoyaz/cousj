# b24-intro-next-member

Fault 3 of the second DS-01 reading (Thu 24 Dec 2026): the next member on a phone could get the previous member's
"How CoUSJ works" sheet.

## CHANGELOG

### Fixed

- "How CoUSJ works" no longer opens for the next member who signs in on the same phone.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B24  | Cloud thread (Claude Sonnet): the first-run sheet's request ends with its member's session. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B24 | Decided by Claude: the pending "How CoUSJ works" request is dropped when its member's session ends or another member's appears (the watch the tap queue and live sharing use); it stays in memory only (05 §7.6 unchanged). | this note        |
