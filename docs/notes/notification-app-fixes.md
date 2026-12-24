# notification-app-fixes

Eight faults in how the app takes notifications, found by the notification screens check of Thu 24 Dec 2026.

## CHANGELOG

### Fixed

- B25: a suspension or ban reaches the open app; the inbox shows the moderator's message and which way a contest
  went; a push is listed while the app is open; turning notifications on in the phone's settings registers the
  phone; the bell is read again on return and after the inbox's mark; a push tap expires after 10 minutes of
  waiting for the sign-in.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B25  | Cloud thread (Claude Sonnet 5.6): eight app-side notification faults, failing tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                             | Recorded in full                     |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Thu 24 Dec 2026 | B25 | Decided by Claude: 05 §12.3's 10 minutes for a push tap count from when the app first got the tap, not from the push's delivery, so an old push tapped now still opens. The contest titles say "Contest accepted" or "Contest not accepted", since both parties read them. 05 §11's in-app toast is still not built. | `apps/mobile/src/lib/push-native.ts` |
