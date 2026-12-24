# b36-edit-quote-client

B36 part 3c, the app's call for the edit quote (DS-09): `quoteEdit(client, { tripId, departureAt }, signal)` in
`@cousj/api-client` and `parseEditQuote` in `@cousj/schemas`. The parser checks that the answer holds together as
`trip-quote`'s edit mode builds it: the trip's own stops in order with their ids, the first at the departure, the last
at the arrival (the campus time is that instant or none), times that never go back, shifts naming stops of the quote,
and a broken promise late by at least a second. Not here: the M30 time fields that use it (next part).

## CHANGELOG

### Added

- B36: the app can ask for a driver's edit quote (`quoteEdit`) and read its answer.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): `quoteEdit` and `parseEditQuote` and tests. |
