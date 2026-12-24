# b19-local-signin-config

The local Supabase stack now lets the console's sign-in finish (B19, design 06 §4.1 and §4.2).

## CHANGELOG

### Fixed

- B19: on a plain local stack the console sign-in could not complete. `supabase/config.toml` now allows the console's two
  local callbacks (`http://localhost:5173/auth/callback` and `http://localhost:8088/auth/callback`, as design 06 §4.1
  names them) and turns on the authenticator-app factor (`[auth.mfa.totp]` enrol and verify), so `/mfa` can enrol. Before,
  the browser was sent to `127.0.0.1:3000` after the identity provider and `/mfa` could not enrol. Local stack only: the
  cloud hosts take their redirect list and factor switches from `infra/compose`, which this does not touch.

## AI-USAGE

| Date            | Step | What was done                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B19  | Cloud thread (Claude Sonnet): local sign-in config (redirects, authenticator factor), test first (red). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                      | Ref            |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Thu 24 Dec 2026 | B19 | The local stack allows the console's two local callbacks over http on `localhost` only (exact entries, no wildcard) and turns on the authenticator-app factor; phone factors stay off. A test pins the entries. Staging and production lists are unchanged (`infra/compose`). | design 06 §4.1 |
