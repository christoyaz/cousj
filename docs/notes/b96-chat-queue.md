# b96-chat-queue

B96, part 4 (X7): the chat messages still waiting for the network are kept encrypted on the phone for trips that
have an offline card, and M70 has the quick messages to the driver.

## CHANGELOG

### Added

- B96: waiting chat messages survive a restart, and the offline trip card has quick messages (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B96  | Cloud thread (Claude Sonnet): the durable chat queue and M70's quick messages, tested. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                             | Recorded in full  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| Thu 24 Dec 2026 | B96 | Decided by Claude: the chat queue is a second key, `offline.v1.sends`, in the same encrypted storage, kept only for trips with a saved card, so the flag and the 24 h rule cover it. | 05 §9.3, as built |
| Thu 24 Dec 2026 | B96 | Decided by Claude: the offline card also keeps the trip's conversation id (an id, no new personal data), which the quick messages need with no network.                              | this note         |
