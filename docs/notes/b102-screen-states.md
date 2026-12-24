# b102-screen-states

Loading, error and empty states on My trips, Requests, one request and Chats (found by the screen-state walk). The
failed re-read of the Requests tab itself is in `b33-lists-live`, which this sits on.

Merge of main, Thu 24 Dec 2026: main had since built My trips' own refresh strip, empty Upcoming and re-read on
reconnect; those are kept as main has them, and this branch adds the re-read on a notification or a topic join. It
carries no migration of its own.

## CHANGELOG

### Fixed

- B102: a failed re-read keeps the shown chats under "Couldn't refresh."; offline, Requests shows the offline strip
  alone; My trips also reads again on a notification or a topic join; a refused Withdraw says why, in place of any earlier
  notice; a request shows a skeleton while it loads.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B102 | Cloud thread (Claude Sonnet, Opus review): screen states on trips, requests, chats. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                        | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B102 | Decided by Claude (design): My trips uses its one empty line, "No trips in the next 7 days.", with Find a ride and Offer a ride, also above Past and under a chip with no trip. | this note        |
