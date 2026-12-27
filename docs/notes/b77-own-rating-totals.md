# b77-own-rating-totals

The student's decision of 27 Dec: a member reads only their own rating totals, never single ratings. No client role
reads `public.ratings`; the tags of the member's own summary wait for the minimum count, as the average does. The data
export still lists what the member gave. Left as before: the member's own average and count move with each new rating,
so from the fourth on a change of average hints at that rating's stars.

## CHANGELOG

### Changed

- B77: a member reads only their own rating totals, never a single rating (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B77  | Cloud thread (Claude Sonnet): single ratings closed to members, matrix and tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                              | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B77 | Decided by the student: a member reads only their own totals, never single ratings.                                                                   |                  |
| Sun 27 Dec 2026 | B77 | Decided by Claude: that covers the rows the member wrote too, and the tags of the own summary below the minimum count; the data export keeps "given". |                  |
