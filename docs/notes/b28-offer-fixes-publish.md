# b28-offer-fixes-publish

A lost publish answer and a campus closed mid-draft (B28).

## CHANGELOG

### Fixed

- B28: Offer a ride finds the trip after a publish whose answer was lost, and words a campus closed meanwhile.

## AI-USAGE

| Date            | Step | What was done                                                                         |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B28  | Cloud thread (Claude Sonnet): fixed the two M20 faults of the deep check, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B28 | Decided by Claude: a publish with no answer (network, timeout, blocked, unknown) keeps its key and quote while the draft is unchanged and resends them first, since idem_begin replays before the quote is checked; quote_expired takes a new quote. | This note.       |
