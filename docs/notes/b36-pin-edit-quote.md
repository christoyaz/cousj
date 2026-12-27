# b36-pin-edit-quote

B36, part 1 of the pin edit: the driver's edit quote takes a moved pin, and the trip's base route follows it (03 §3.8,
04 §3.3.2 step 6 and §3.3.3). The app (parts 2 and 3) follows.

## CHANGELOG

### Added

- B36: the edit quote of `trip-quote` takes the driver's moved pin: snap and route checks as at publish, the stops routed
  through it, and the base route of the pin and the campus stored with the quote; saving the edit writes it on the trip.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the edit quote takes a moved pin, database and function. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                    | Recorded in full                                  |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Sun 27 Dec 2026 | B36 | Decided by Claude, on the PC manager's order: a driver may move the trip's point in an edit (the designs ask for it; the decisions of 22 Dec that left it out are replaced). The edit quote stores `base_distance_m` and `base_duration_s` only for a moved end (over 1 m). | `docs/design/03-domain-logic.md` §3.8 (as built). |
