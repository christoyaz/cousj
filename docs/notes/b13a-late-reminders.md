# b13a-late-reminders

## CHANGELOG

### Fixed

- B13a: a trip reminder that was retried is no longer sent more than 10 minutes late, or after its seat was cancelled or its time moved, nor to a driver who has started.

## AI-USAGE

| Date            | Step | What was done                                              |
| --------------- | ---- | ---------------------------------------------------------- |
| Thu 24 Dec 2026 | B13a | Cloud thread (Claude Sonnet): late reminders at the claim. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                              |     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B13a | Decided by Claude, accepted limit: a departure moved away and back while its reminder waits can lose that reminder, since the cancelled row keeps its key. It needs two edits within minutes; re-keying reminders is not worth it for a generic push. |     |
