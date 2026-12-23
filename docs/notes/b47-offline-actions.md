# b47-offline-actions

B47, the offline half: actions that need the server are greyed without network, on a request's answers, asking
for a seat, posting a request, a driver's changes, a contest, reporting, blocking and unblocking.

## CHANGELOG

### Added

- Without network, answering a request, asking for a seat, posting a request, answering a driver's change, contesting,
  reporting, blocking and unblocking are greyed, with the reason beside them.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): the offline reason line and the greyed actions, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: greyed actions land in parts. Left for later: cancelling a seat or a trip, withdrawing a request, publishing, and other screens. | This note        |
