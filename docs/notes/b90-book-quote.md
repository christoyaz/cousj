# b90-book-quote

B90 part 2a: the passenger's route quote for booking an instant trip, database side. Off behind
`features.instant_booking`; no screen or Edge Function calls it yet.

## CHANGELOG

### Added

- Switched off: the database side of the quote a passenger asks for before booking an instant trip.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B90  | Cloud thread (Claude Sonnet): begin_book_quote, book_quote_context, the quote store, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B90 | Decided by Claude: the passenger's booking quote is an insert quote that names no request, made only for an instant trip and never by its driver. A driver's accept cannot use one. | design 03 §4.3   |
