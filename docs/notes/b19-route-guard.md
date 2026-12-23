# b19-route-guard

The console's route guard, the top-bar Sign out and the stand-in sign-in of the browser specs (B19 part 6).

## CHANGELOG

### Added

- B19 part 6: the console shows its pages only to a staff session that has started. A visitor with no session goes to
  `/login` (with the reason the last session ended, so the page can say "signed out for inactivity" and the like), a
  member who still owes the second factor goes to `/mfa`. The top bar shows the staff member's name and a Sign out
  button: it ends this tab's session, then the browser goes to the IdP's end-session URL for the configured provider
  (`VITE_IDP_END_SESSION_URLS`), or to `/login` when none is set. The session timers are now mounted inside the guard.
  A read the server refuses with `reauth_required` (sign-in older than 8 hours) ends the session as expired; a write refused with the same code is the step-up refusal and keeps its page. The Sign out address carries `post_logout_redirect_uri` (this console's `/login`) and, for Keycloak, `client_id=cousj-supabase`.

## AI-USAGE

| Date            | Step | What was done                                                                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B19  | Cloud thread (Claude Sonnet): the route guard, Sign out and the browser specs' stand-in sign-in, with their tests (tests first). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Ref     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| Wed 23 Dec 2026 | B19 | Decided by Claude (technical; B19 part 6). The reason a session ended is held by the AuthProvider (`endLocal(reason)`, cleared when the next staff session starts), so the guard's redirect to `/login` carries it whichever redirect wins when the timers end a session; a real-provider test proves it for idle and expired. The browser specs sign in through the console's own pages against stand-in auth endpoints (`openSignedIn` in `e2e/rpc-stub.ts`), never through a switch in the console. The Sign out button leaves after 10 seconds even if the server never answers. Only reads are watched for `reauth_required`, because the step-up refusal of a write (a ban or a setting) uses the same code and its page keeps its dialog. Not done here: 06 §4.2 step 6, a later `mfa_required` from a call mid-session sends the member to `/mfa`; it needs the pages' errors to reach one place and is left for its own part. The browser stand-in answers the IdP hop with a small page that redirects, since Playwright's WebKit cannot fulfil a redirect status (the nightly WebKit run has not been run for this part). | 06 §4.4 |
