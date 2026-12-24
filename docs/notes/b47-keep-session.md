# b47-keep-session

B47: a firewall page or a rate limit on a token refresh no longer signs a member out.

## CHANGELOG

### Fixed

- B47: members stay signed in when a firewall page or a rate limit answers the app's token refresh.

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B47  | Cloud thread (Claude Sonnet): found the sign-out, wrote its tests and the guard. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B47 | Decided by Claude: a token refresh ends the session only on GoTrue's codes for a token or session that is over or not valid, user_banned, or the token hook's not_eligible, account_inactive and reauth_required. Any other refusal, and a 200 with no session, is retried later; after a 429 the app waits Retry-After, else 60 s, at most 5 min. The console's client is unchanged. | This note        |
