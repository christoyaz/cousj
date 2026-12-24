# b28-offer-fixes-publish

A lost publish answer and a campus closed mid-draft (B28).

## CHANGELOG

### Fixed

- B28: Offer a ride finds the trip after a publish whose answer was lost, and words a campus closed meanwhile.
- B28: Offer a ride says why Next is off: the hours, the 3-hour span, the 7-day horizon or an arrival too early.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B28  | Cloud thread (Claude Sonnet): fixed the two M20 faults of the deep check, with tests.            |
| Thu 24 Dec 2026 | B28  | Cloud thread (Claude Sonnet): M16 says why for every time fault that keeps Next off, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B28 | Decided by Claude: a publish with no answer (network, timeout, blocked, unknown) keeps its key and quote while the draft is unchanged and resends them first, since idem_begin replays before the quote is checked; quote_expired takes a new quote.                                        | This note.       |
| Thu 24 Dec 2026 | B28 | Decided by Claude: every time fault on M16 shows under its field (hours, 3 h span, 7-day horizon for a one-off on the last chip, arrival too early with no drive yet). A missing campus, point or time gets no sentence: the empty row or field shows it (S0-101, errors only when needed). | This note.       |
