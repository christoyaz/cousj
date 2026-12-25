# b76-rating-summary

## CHANGELOG

### Added

- Members can read their own rating summary and reliability counts (behind `features.ratings`, off).

## AI-USAGE

| Date       | Step | What was done                                                       |
| ---------- | ---- | ------------------------------------------------------------------- |
| 2026-12-24 | B76  | Sonnet: `get_my_rating_summary` and the counting rule, tests first. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                 | Recorded in full |
| --------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B76-1 | The counts are a private helper, not a callable `get_reliability_counts(user_id)`: no member can ask for another's counts by id. The pending ratings stay in `list_pending_ratings`, not in the summary. | 02 §6.8.1        |
