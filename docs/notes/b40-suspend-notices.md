# b40-suspend-notices

Two faults in what a suspension, a ban and a deletion request do to other members' seats (B40).

## CHANGELOG

### Fixed

- B40: a suspension, a ban or a deletion request now sends each person one push, however many of their seats it ends; every seat keeps its own inbox line, a weekly seat that a ban ends included.
- B40: a suspension or ban stops whole, to be tried again, when a seat or trip appeared while it was waiting, instead of going on without the right locks.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B40  | Cloud thread (Claude Sonnet): two sanction faults fixed test first; Opus critic. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                         |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B40 | Decided by Claude: one push per recipient per operation is keyed by the database transaction (DL-17; a deletion's also by the member who leaves, since the job completes several in one); no new column and no signature change. |     |
| Thu 24 Dec 2026 | B40 | Decided by Claude: a suspension that finds a new seat or trip after its lock wait refuses with `invalid_state`, reason `seat_appeared`, as the deletion request does (03 §1.8), rather than lock a trip after the user locks.    |     |
| Thu 24 Dec 2026 | B40 | Decided by Claude: the race test's session waits for its end marker on both output pipes; before, an error could arrive after a run had already counted as passed.                                                               |     |
