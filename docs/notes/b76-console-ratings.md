# b76-console-ratings

## CHANGELOG

### Added

- B76: the server sends a member's rating average, count and tags on the console's member read, only while `features.ratings` is on.

## AI-USAGE

| Date            | Step | What was done                                                    |
| --------------- | ---- | ---------------------------------------------------------------- |
| Thu 24 Dec 2026 | B76  | Claude Sonnet: the server key of the Ratings block, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B76 | Decided by Claude: the block is a `ratings` key of `admin_get_user`, so it costs no extra read or audit row. The function must be rebuilt from main's newest text at landing. | 06 §9.5          |
