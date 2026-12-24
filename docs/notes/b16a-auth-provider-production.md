# b16a-auth-provider-production

`auth.provider`, the public setting that tells the app and the console which sign-in to open, is seeded `keycloak` and
nothing wrote it. On a production host no administrator could sign in to change it. `deploy.sh` now writes it from
`AUTH_PROVIDER` on production, as design 01 §6.2 says it does.

For the install guide (DG chapter 05 step 5, chapter 12 row 2.6): a production deploy now sets `auth.provider` to
`azure` itself, so no one changes it by hand. Staging keeps what is saved. The app's own refusal of Keycloak (design 01
§8.5) is still not built.

## CHANGELOG

### Fixed

- B16a: a production deploy now tells the app and the console to open Microsoft's sign-in; before, a new production
  server kept the test provider and nobody could sign in to change it.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B16a | Cloud thread (Claude Sonnet): production deploys write the sign-in provider the app opens. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                          | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B16a | Decided by Claude: `deploy.sh` writes `auth.provider` on production only, rather than `preflight.sh` refusing a production database that still holds `keycloak`, which no first install could get past. Staging is left as it is. | 01 §6.2          |
