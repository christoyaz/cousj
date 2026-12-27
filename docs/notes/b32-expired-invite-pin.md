# b32-expired-invite-pin

An expired pending invite no longer shows the driver the passenger's pin row before the next tick.

## CHANGELOG

### Fixed

- B32: after an invite expires, the driver who sent it can no longer read the passenger's pin request while the tick has not closed it.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B32  | Cloud thread (Claude Sonnet): failing pgTAP rows first, then the pin helper re-created. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                         | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sun 27 Dec 2026 | B32 | Decided by Claude: `private.rls_pin_inviter` counts a pending invite only while `expires_at > now()`; an accepted one keeps its view, as before. | This note        |
