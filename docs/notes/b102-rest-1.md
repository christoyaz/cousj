# b102-rest-1

The chat list and the open chat stay current, and a failed re-read says so (ported from the B102 screen states
and B33's live lists, which had not landed).

## CHANGELOG

### Fixed

- B102: the Chats tab and the tab counts read again on a new notification and when the app comes back, and a failed
  re-read keeps the chats under "Couldn't refresh.".
- B35: a message is no longer marked read while the app is in the background.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B102 | Cloud thread (Claude Sonnet): ported the unlanded chat states, tests first. |
