# b37-seat-client

B37 (the passenger's weekly seat): the app's typed calls and parsers for a standing weekly seat.

## CHANGELOG

### Added

- B37: the app's typed calls and parsers for reading a weekly seat, ending it, and cancelling one booked week together with its weekly seat. Nothing in the app calls them yet.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                              |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): `getSeriesBooking`, `endSeriesBooking`, `getWeeklyCancelTerms`, `cancelWeeklyBooking` and their schemas parsers, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                   | Recorded in full                             |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Thu 24 Dec 2026 | B37 | Decided by Claude (coordinator's go, 24 Dec): the calls refuse an answer about another seat or booking than the one sent, send no price or client time, and `endSeriesBooking` carries no request key (the server call is idempotent); a weekly cancel always sends the acknowledgement flag and the key the caller gives. | `packages/api-client/src/series-bookings.ts` |
