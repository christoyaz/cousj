# b77-own-rating-totals

The student's decision of 27 Dec: a member reads only their own rating totals, never single ratings. No client role
reads `public.ratings`. A member's own average and tags (summary and export) are the grouped ones others see, moved by
three or more ratings at once, since a live total read twice would give a single rating by difference; the count
stays live. The data export still lists what the member gave.

## CHANGELOG

### Changed

- B77: a member reads only their own rating totals, never a single rating (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B77  | Cloud thread (Claude Sonnet): single ratings closed to members, matrix and tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B77 | Decided by the student: a member reads only their own totals, never single ratings.                                                     |                  |
| Sun 27 Dec 2026 | B77 | Decided by Claude: that covers the rows the member wrote too; the own average and tags are grouped in threes; the export keeps "given". |                  |
