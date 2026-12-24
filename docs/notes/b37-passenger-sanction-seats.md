# b37-passenger-sanction-seats

B37 part 8h (the passenger's weekly seat): a ban or a suspension reaches the member's own standing seats.

## CHANGELOG

### Fixed

- B37: when a member is banned, their own standing weekly seats (as a passenger) end; when they are suspended, those seats pause. Before, only the seats of a banned or suspended driver's series followed the sanction. Nothing can ask for a weekly seat yet, so no member sees a change.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): private.suspend_effects ends or pauses the member's own standing seats, test 94. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full                                           |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (coordinator's go, 24 Dec; design 03 SB-2 and SB-4): a ban ends the member's own standing seats as a passenger and a suspension pauses them, inside `private.suspend_effects`, which takes the series of those seats FOR NO KEY UPDATE with the member's own series before any trip or user lock (03 §1.8 level 2). The reason on an ended seat is the neutral `ended_by_passenger`, because the driver reads `ended_reason` and it must not say why; neither side is told by this step (the sanction already tells the member, and the driver finds the seat ended). The way back from a pause is the renewal (part 8e), as the series' own resume brings back only seats of active members. Found by Claude's independent Round 2 of part 8d-1 (a ban left the seat active). | docs/design/03-domain-logic.md (B37 part 8h as-built note) |
