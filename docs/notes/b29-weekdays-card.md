# b29-weekdays-card

The person card's "Drives this trip every Monday" line (DS-03), app part: the answer parsers and the trip page.

## CHANGELOG

### Added

- B29: the answer parsers read `series_weekdays` of a search row, a booked passenger's trip page and a requester's trip page (`seriesWeekdays`, null for a one-off trip or a server that does not send it), and the driver card on the trip page now says "Drives this trip every Monday" (one day) or "Mon · Wed · Fri" (several), from the search row, the requester page and the booked page alike.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the weekdays parsers, `formatWeekdays` and the driver card line. |
