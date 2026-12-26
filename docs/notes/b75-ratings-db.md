# b75-ratings-db

Ratings, the database part, behind `features.ratings` (off) (B75).

## CHANGELOG

### Added

- B75: the server side of ratings, switched off: stars and positive tags after a completed ride, hidden until both have rated; the member's export includes them.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B75  | Cloud thread (Claude Sonnet): ratings table, submit and pending-list RPCs. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                        |       |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Thu 24 Dec 2026 | B75 | Student: the extras start now, before G-Q, each off behind its flag until the student approves it; X4 ratings is one of the first.                                                                              |       |
| Thu 24 Dec 2026 | B75 | Decided by Claude: the rating window starts at the booking's completed_at (03 §4.8; the same instant as the arrival 02 §6.9.1 names).                                                                           |       |
| Thu 24 Dec 2026 | B75 | Decided by Claude: across a block, either way, the ride cannot be rated and is not listed, as other reads of the ride hide it. A one-sided rating never counts, so blocking gives nobody a way to dodge one.    |       |
| Thu 24 Dec 2026 | B75 | Decided by Claude: rating.revealed reaches the side who rated first; the second side learns it from submit_rating's answer (the event emitter never notifies a member of their own act, 03 §1.7).               |       |
| Thu 24 Dec 2026 | B75 | Decided by Claude: the private report after 1 or 2 stars is a report on the member with source `rating` (a rating has no text to report); the app part builds it.                                               |       |
| Thu 24 Dec 2026 | B75 | Decided by Claude: 12 months after the ride, the history job also takes the ride, the rater and the times off a rating (08 §20.7), so it no longer says who rode with whom; the ratee's stars and average stay. |       |
| Thu 24 Dec 2026 | B75 | B75 part 2: one job, `ratings-prompt` (every 5 minutes), sends `rating.requested`; the planned `ratings-close` job is not built, since nothing changes when a window ends.                                      | 03 §6 |
| Thu 24 Dec 2026 | B75 | Decided by Claude: nobody is put up or asked to rate a member they cannot be shown (blocked, banned, suspended, being deleted; 02 §12.1), and a member whose deletion is scheduled is not asked.                |       |
| Thu 24 Dec 2026 | B75 | Decided by Claude: a rating's stars and tags are "other user content" in the iOS privacy manifest (ADR 0006), like a report's category.                                                                         |       |
