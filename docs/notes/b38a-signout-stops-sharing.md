# b38a-signout-stops-sharing

B38a, a sign-out of any kind stops the driver's location task (08 L-2, §5.7; 03 §3.16). Found by the review before the kill switch went on (PR 650).

Notes as built:

- New `features/live/live-account.ts`: `watchSignedIn(onGone)` tells once when the signed-in account is gone. Two sources: auth-js's `SIGNED_OUT` (the Profile and Restricted Sign out buttons, the onboarding sign-out, a refresh the server refused after the token ran out, a ban or suspension that revoked the sessions), and a look at the stored session every 20 s (and once at the start), because B08b's own `signOut` removes the stored session itself when GoTrue cannot be reached and auth-js then emits no event (#209). A store that cannot be read, or a client that is not there yet, is not a sign-out.
- `live-start.ts`: a new optional port `watchAccount` (default: `watchSignedIn`). `beginLiveSharing` starts the watch once sharing runs; the watch is let go with the restart listener when sharing ends; a gone account ends sharing the way `endLiveSharing` does: quietly, no stop notice, no `onStopped`, the task stopped and the realtime socket handed back its own token. A watch of an older begin cannot end a newer one (the generation check).
- No sign-in or session code was touched: `auth/sign-in.ts`, `BootProvider`, `restricted/queries.ts` and `onboarding/queries.ts` are as they were.
- Not done on purpose: the server's `live_sessions` row is not ended by the client. 03 §3.16 writes no `driver_stop` or `app_closed` in v1 (no Stop button): the row stays active until a stop rule or the 2 h cap, and the passengers see the last position go stale (their client's "Last position N min ago"). A ban or suspension ends it on the server anyway (`suspend_effects`, roster change).
- A different account that signs in while a session is still sharing cannot happen without a `SIGNED_OUT` first, so there is no check of the user id.
- Owed, unchanged: the two other lows of the PR 650 review (an e-mail address in a console reason fails the save with a raw error; design 08 line 1061 on the step-up for settings).
- Nothing was seen on a device.

## CHANGELOG

### Fixed

- B38a: signing out, or losing the session, now stops sharing the driver's position at once.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): a sign-out of any kind stops the driver's location task. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude (technical; B38a): sign-out ends the client's sharing through a watch of the signed-in account (SIGNED_OUT and a 20 s look at the stored session), not through a call in the sign-in code, so the sign-in files stay as the student reviewed them. The server's session row is left to the stop rules and the cap (03 §3.16: no `driver_stop` or `app_closed` in v1). | 08 L-2, §5.7     |
