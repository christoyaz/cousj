# b33-row-effect

A request card on the Requests tab says what the stop adds, and when it breaks the promise (demo walk, DS-04).

## CHANGELOG

### Fixed

- B33: a request card now shows what the passenger's stop adds to your drive, and warns when it breaks your promise.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B33  | Cloud thread (Claude Sonnet): the demo walk found request cards without the stop's effect. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B33 | Decided by Claude (technical, replaces part 1 of B33 Z2): M13 asks the insert quote of each to-campus request, one at a time, as 05 M13 shows the effect on the card. A quote is asked again only when the trip has changed or it failed, at most 5 per read, and the run stops at `rate_limited`, since the limit of 30 quotes a minute is shared with M29. No server change. | this note        |
