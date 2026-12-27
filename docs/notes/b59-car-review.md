# B59 — a moderator reviews a category default car, server side (C13, X1 flag off)

## CHANGELOG

### Added

- A car saved as a category default waits for a moderator, who approves it, lowers its category or rejects it; the driver is told (B59, server side; the price reads the decision in a later change).

## AI-USAGE

| Date            | Step | What                                                                                           |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B59  | Cloud thread (Claude Sonnet, Opus review): car review columns, two staff calls and the export. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                 | Recorded in full       |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sun 27 Dec 2026 | B59 | Decided by Claude: the decide call also takes the model and year the moderator saw; a new plate or year reopens an approved or downgraded car and never lifts a rejection; a lowered car takes the smaller category's name, as 06 §9.13 says, so riders then see that name. The price functions read `review_status` in a change of their own, not here. | 06 §9.13, as-built row |
