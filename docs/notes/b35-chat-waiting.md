# b35-chat-waiting

A chat message waiting for the network is no longer lost when the member leaves the chat.

## CHANGELOG

### Fixed

- B35: a message waiting for the network is kept and sent while the app is alive, also after leaving the chat.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B35  | Cloud thread (Claude Sonnet, Opus review): keep a waiting chat message after leaving it. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                          | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B35 | Decided by Claude (technical): unsent messages of a closed chat screen are held in memory and tried every 10 s from the app's root, under the same `client_msg_id`; dropped at sign-out and account change; into a chat closed or blocked meanwhile nothing is sent and the bubble shows as failed (05 §9.1, D8). | this note        |
