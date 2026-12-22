# b38a-signout-always

B38a, signing out on this phone always stops location sharing and clears the session, even with an expired sign-in and no network (08 L-2, §5.7 logout; 05 §6.1). Closes the two gaps left open by the account watch (PR 655), found by its review.

Notes as built:

- New `features/auth/sign-out-here.ts`: `signOutOnThisPhone()`, the one Sign out of this phone. `signOutHere` (Profile and Restricted pages) and `useSignOut` (charter page) are now one line each and call it. Order: end the live sharing first (`endLiveSharing` for the shared trip, then `stopLiveSharing`; no network), remove the realtime channels, unregister the push token (3 s, as before), then end the session. Each early step has a 3 s limit and a fault of any step is swallowed, so the page can always go to the index. It never rejects.
- Why the session stayed: auth-js 2.118 `_signOut` runs inside `_useSession`; with an expired access token and no network its refresh fails (it retries for about 25 s) and `_signOut` answers the error BEFORE it removes anything, so the session stayed stored and no `SIGNED_OUT` was emitted (proved with the real client in `sign-out-here.test.ts`). With a valid token and no network auth-js removes the session itself. Now: a stored session whose `expires_at` has passed is removed by hand first (`removeStoredSession`, exported from `sign-in.ts`, which also removes the user key and the PKCE verifiers), and then `signOut` finds nothing, needs no network and emits `SIGNED_OUT`, which re-runs the boot gate as for any sign-out. Otherwise `signOut` is asked as before and given 5 s; an error, a throw or no answer in time is followed by the same removal and one more `signOut` (1 s limit). A slow answer that ends in an error later removes again, so a refresh that came back late cannot leave a session saved.
- The server's refresh token is not revoked for an expired session (it would take a refresh first, which is the call that cannot be made); it expires on its own. For a valid session nothing changes: GoTrue ends it when it can be reached.
- `features/live/live-account.ts`: `watchSignedIn(onGone, source, userId)` now also holds to the member who started sharing. A session of another member, brought by `SIGNED_IN`, `TOKEN_REFRESHED`, `USER_UPDATED` or `INITIAL_SESSION`, or found at a look, ends sharing at once (a removal with no event followed by another member's sign-in within 20 s was missed before). `live-start.ts` passes the id it read at the begin (`watchAccount(onGone, userId)`); a session whose id cannot be read is no reason.
- The sign-in itself is not touched: `signIn`, `completeCallback`, `BootProvider` and the stored-session format are as they were; `sign-in.ts` changes by one word (`removeStoredSession` is exported). `sign-in.ts`'s own six-step `signOut` still has no production caller and its Keycloak end-session page is not wired here.
- Not done on purpose, unchanged: the server's `live_sessions` row is not ended by the client (03 §3.16: no `driver_stop` or `app_closed` in v1; the stop rules and the 2 h cap end it). Nothing was seen on a device.

## CHANGELOG

### Fixed

- B38a: Sign out now always stops sharing the position and clears the session on the phone, even with an expired sign-in and no network; another member signing in also stops it.

## AI-USAGE

| Date            | Step | What was done                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38a | Cloud thread (Claude Sonnet): one Sign out that ends sharing and the session offline, test-first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B38a | Decided by Claude (technical; B38a, the student's order of 22 Dec): sign-out ends sharing first and removes an expired stored session by hand (no refresh, no network) before asking auth-js, so `SIGNED_OUT` still fires; the server's refresh token of an expired session is left to expire. The sharing watch also ends on another member's session. The sign-in code is not changed. | 08 L-2, §5.7     |
