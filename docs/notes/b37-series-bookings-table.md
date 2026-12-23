# b37-series-bookings-table

B37 part 1 of 5 (the passenger's weekly seat): the standing booking's table and who reads it. No RPC yet.

## CHANGELOG

### Added

- B37: the table of standing weekly bookings (`series_bookings`), read by the passenger and the driver only. A passenger with a standing seat can now read their weekly series and its skipped dates. Nothing in the app creates a standing seat yet.

## AI-USAGE

| Date            | Step | What was done                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B37  | Cloud thread (Claude Sonnet): series_bookings table, edges, policy, series link, matrices, inventory rows and pgTAP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full                                           |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Wed 23 Dec 2026 | B37 | Decided by Claude (coordinator's go, 23 Dec): B37 is built in five parts, database first: (1) the table, (2) the weekly request and the accept, (3) renewal and the series hooks, (4) end and read of a standing seat and the weekly scope of cancel and remove, (5) the app. The table follows design 02 §6.4.4 column for column; its policy has no block filter, as the design's line (the passenger's and the driver's own rows). `ended_reason` has a clean-text check the design does not name. Retention rows in the inventory name the existing privacy-retention job: its 12-month and 30-day steps for this table come with part 3. | supabase/migrations/20261222950000_b37_series_bookings.sql |
