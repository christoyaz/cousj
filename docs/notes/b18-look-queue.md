## CHANGELOG

### Changed

- Console, new look: the report queue's filters sit on one white card, in one row on a wide screen, with the drawn chevron, and the count of open reports on a member sits to the right (B18).
- Console: the report queue's default status filter reads "All open" (it was "Open, in review and escalated"), so it fits its box.

## AI-USAGE

| Date            | Step | What was done                                                      |
| --------------- | ---- | ------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B18b | Claude put the report queue's filters on a card, tested.           |
| Thu 31 Dec 2026 | B18  | Claude (Sonnet) built the queue's three review points, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                        | Recorded in full     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Thu 31 Dec 2026 | B18 | Decided by Claude: the report queue's default status choice reads "All open" (the same three states), because the longer words were clipped in the one filter row from 1280 px. | this note's queue PR |
