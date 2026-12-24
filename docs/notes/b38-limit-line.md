# b38-limit-line

B38a, the passenger's line « Sharing ended (time limit) » (design 05 M36), which tells a passenger that the driver's live sharing stopped because the session reached its time limit and not because the driver stopped it.

Notes as built:

- The student said yes to this note and to the thread posting its own true review lines on this one pull request (Thu 24 Dec 2026, 08:10Z, relayed by the PC manager).
- A passenger cannot read why a session ended (08 §8.2: a passenger reads the session row only while it is active, and `live.ended` is generic on purpose; no server or matrix change). So the phone infers the limit: the session is gone, this phone first found it gone at or after the `expires_at` it last read (less `LIMIT_SLACK_MS`, 60 s, for a phone clock behind the server: the app keeps no server time offset), and it read the session as active within `POLL_ACTIVE_MS` plus that slack of `expires_at`. Any other end (a block, an interrupt, a phone that slept through an early end and reads the empty row only after the limit) reads the plain « Sharing ended ». The inference can be wrong in wording only: a phone clock ahead of the server can read an early end as the limit, a clock more than 60 s behind can read a real limit as the plain « Sharing ended », and a phone that slept through the real limit (its last active read older than two minutes before it) reads the plain line too, which is the safe direction.
- `expires_at` is meant to reach the booked passenger: design 08 §8.2 lets a confirmed or boarded passenger read the session row while it is active, and L-5 says passengers see « Sharing ended (time limit) » after the cap; the passenger's trip day uses it for that line only. The Realtime int test of the passenger's own watcher (`tools/realtime/user-topic.int.test.ts`) pins the answer exactly: `{ status, sessionId, expiresAt }`, with `expiresAt` the instant the planted row holds.
- `packages/api-client` (`watchLiveCar`) now hands `expiresAt` on with `onSession` (the field was already parsed from the row; no new read, no new column). `live-car.ts` keeps `expiresAtMs` and `activeSeenMs` (the time of the last read that found the session active; the store keeps it outside the compared state, so a repeated read changes nothing) and `liveCarView` returns the line kind `endedLimit` after the 30 s wait of `ENDED_AFTER_MS`, as for `ended`.
- A restarted session has its own `expires_at`: a read with a different `expires_at` is a change, and only the last one tells why the session ends. Merged with main's `activeSince` and the live times (the car's silence still counts from the first time the session was seen, also over a restart read).
- The line is a text line, not a colour (research 09 §4): `tripday.live.endedTimeLimit`, « Sharing ended (time limit) », no dot, as for « Sharing ended ».
- Never seen on a device. Component and unit tests only.

## CHANGELOG

### Added

- Passengers: when the driver's sharing stops because the session reached its time limit, the trip day says « Sharing ended (time limit) ».

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the passenger's « Sharing ended (time limit) » line, from expires_at. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                        | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B38a | Decided by Claude (the coordinator agreed 23 Dec; the student said yes to this note on 24 Dec): the phone infers the time limit from expires_at, so no server or matrix change. | this note        |
