# b102-screen-states

Loading, error and empty states on My trips, Requests, one request and Chats (found by the screen-state walk). The
failed re-read of the Requests tab itself is in `b33-lists-live`, which this sits on.

## CHANGELOG

### Fixed

- B102: a failed re-read keeps the shown trips and chats under "Couldn't refresh."; My trips says when nothing is
  coming and reads again by itself after a reconnect; a refused Withdraw says why; a request shows a skeleton
  while it loads.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B102 | Cloud thread (Claude Sonnet, Opus review): screen states on trips, requests, chats. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                        | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B102 | Decided by Claude (design): My trips uses its one empty line, "No trips in the next 7 days.", with Find a ride and Offer a ride, also above Past and under a chip with no trip. | this note        |
