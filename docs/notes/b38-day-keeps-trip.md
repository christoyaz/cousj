# b38-day-keeps-trip

B38, the trip day keeps its loaded trip when a re-read gets no answer (05 M36 States S-OFF and §9.1: the last loaded stops and times stay). Found by the deep check of the trip-day screens (24 Dec; `audits/screens-trip-day-24dec.md`, fault 1). Before, every read that failed, also one after a tap, replaced the whole day by the full-page error, so a bad moment on the network took away the pickup code, Navigate and Arrived.

Notes as built:

- `useTrip` keeps the shown trip when a re-read fails (no answer, or an error of the server); a first read with nothing loaded still shows its error and Try again, and the server's own `not_found` still shows. It applies to every screen that reads a trip with `useTrip`, as they all hold a loaded trip. No strip says that the day is not fresh: that is the offline strip (fault 7), a later part.
- The existing check "stays closed after Done when a failed read of the trip and Try again bring the day back" asserted the full-page error; it now asserts that the day stays (Close, no Try again) and the wrap-up stays closed. It checks more, not less.

## CHANGELOG

### Fixed

- Trip day: a read of the trip that fails no longer replaces the day by an error page; the last loaded day stays.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): a failed re-read keeps the loaded trip on the trip day. |
