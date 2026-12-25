# b75-ratings-app

Rating a trip in the app (M48), behind `features.ratings` (off) (B75).

## CHANGELOG

### Added

- B75: the app's rating screen (stars and tags) and "Rate" on the arrival sheet; they appear only when ratings are switched on.

## AI-USAGE

| Date            | Step | What was done                                               |
| --------------- | ---- | ----------------------------------------------------------- |
| Thu 24 Dec 2026 | B75  | Cloud thread (Claude Sonnet): rating screen and its client. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                       |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B75 | Decided by Claude: M48 uses the largest existing avatar (64 dp, not the board's 96 dp) and the full name in the question (S0-34). The offer of a private report shows after sending, from the server's answer. |     |
| Thu 24 Dec 2026 | B75 | Owed for M48: the entry from the rating.requested notification and from Home, which come with the reminder job.                                                                                                |     |
