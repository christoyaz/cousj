# b24-first-run-faults

Faults 1 and 2 of the second DS-01 reading (Thu 24 Dec 2026): About you before the terms, and terms asked for but
not shown.

## CHANGELOG

### Fixed

- Opening the app before "Before you start" was finished no longer lands on "About you", where Continue was refused
  with no way out.
- "Before you start" shows the terms when only the 18+ confirmation is still missing.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B24  | Cloud thread (Claude Sonnet): the first run keeps its order and M06 always shows what it asks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B24 | Decided by Claude: Home asks for About you only once the boot says `active`, and About you refused with `account_inactive` runs the boot again and goes to "Before you start" itself. When both texts are accepted and only 18+ is missing, M06 reads and shows both again, so its first tick box names terms on the page; Continue still records 18+ alone. | this note        |
