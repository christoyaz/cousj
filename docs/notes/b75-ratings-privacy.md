# b75-ratings-privacy

Two privacy faults in ratings (X4), found while drafting the next privacy notice. The feature is off.

## CHANGELOG

### Fixed

- Switched off: the data export no longer gives an average of ratings received below the number at which an average
  may be shown, and the rating screen no longer suggests that a one-sided rating is shown after 7 days.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B75  | Cloud thread (Claude Sonnet): export average and hidden-rating text, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                          | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B75 | Decided by Claude: the export gives the average of ratings received from `ratings.min_for_average` on, and the count at any time. | design 02 §6.9.1 |
| Sun 27 Dec 2026 | B75 | Decided by Claude: the rating screen says a one-sided rating is never shown after 7 days from the ride, as the server does.       | design 05 M48    |
