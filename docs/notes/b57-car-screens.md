# b57-car-screens

Extra X1: My cars (M46) and the car form (M47), behind `features.vehicles` (off).

## CHANGELOG

### Added

- B57: with the extra on, Profile's "My cars" lists a member's cars (up to three), and they can add, change and
  remove one. A model not on the list is picked by category.

## AI-USAGE

| Date            | Step | What was done                                                       |
| --------------- | ---- | ------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B57  | Cloud thread (Claude Sonnet): M46, M47, Profile's row, their tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                              | Recorded in full       |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Thu 24 Dec 2026 | B57 | Decided by Claude: the app reads that the extra is off from `list_my_vehicles` itself (`not_available`), so Profile shows no "My cars" row then. The colour swatches of X1-4 and the car row of M19 and Edit profile follow in their own parts.       | review-log X1-4, X1-12 |
| Thu 24 Dec 2026 | B57 | Decided by Claude: left after the review for a later part: the daily save limit reads as a one-minute wait, no sign while a search runs, an edited car's variant and the plate's early error. Not yet seen on a phone: the keyboard covering nothing. | review-log X1-4        |
