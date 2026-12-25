# b39-note-filter

The word filter also checks request and invite notes (B39; 08 §9.4).

## CHANGELOG

### Added

- B39: a seat request or invite whose note the community rules refuse is not sent, and counts towards the same limit and automatic report as a refused message.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the word filter on request and invite notes, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B39 | Decided by Claude: the note filter runs after the state checks and before the daily caps, a refusal frees the request id, and its report's source is `trip`. Trip notes and pickup labels stay unfiltered. | 08 §9.4          |
| Fri 25 Dec 2026 | B39 | Decided by Claude: the general limit message says "Try again later", not "in a minute", since some limits (the word filter's) last up to 24 hours.                                                         | 05 §4.4          |
