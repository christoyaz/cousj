# b29-series-weekdays

The data behind the person card's "Drives this trip every Monday" line (DS-03): database part.

## CHANGELOG

### Added

- B29: a booked passenger's trip page, a requester's trip page and each search row carry `series_weekdays`, the weekdays (ISO, 1 = Monday) of the trip's own series while that series is active and the trip is not detached from it, otherwise null. Nothing else of the series is sent. The app reads it in a follow-up pull request.

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the `series_weekdays` key on get_trip and search_trips, its test and rows. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full                                           |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Wed 23 Dec 2026 | B29 | Decided by Claude: the weekly line reads the trip's own series through a private helper, not the series table, and sends only the sorted weekdays, only for an active series and an undetached trip, only on the passenger and requester pages and the search rows (never the driver's page), and not once the trip is completed, cancelled or lapsed. This is the read-model field design 05 §13 names (the context trip's weekly days on the search rows, M35's line); get_person_card takes no trip, so the trip page carries it for the card instead. 08 V-2, AC-01 and §6.3 said the weekly rule is never in search; they are amended in this pull request (the table stays closed, only the weekdays of the trip's own series travel), and the pull request waits for the student's decision on that point (S0-58 is his own choice, 05 outranks 08). No data matrix cell changes: the readers are those who already read the page or row. | supabase/migrations/20261222210000_b29_series_weekdays.sql |
