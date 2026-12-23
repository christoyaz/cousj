# b43-retention-chat

The nightly job deletes chats 30 days after the trip (B43 part 7b).

## CHANGELOG

### Added

- B43: chats and their messages are deleted 30 days after the trip, unless a report or a contest holds them.

## AI-USAGE

| Date            | Step | What was done                                                         |
| --------------- | ---- | --------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the chat sub-step of the retention job. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                     |     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B43 | Decided by Claude: `job_retention_chat` keeps any thread an open report or contest names, held or not. A held thread goes `chat.purge_after_trip` days after its last report closed; a held thread with no report to date that from is kept. |     |
