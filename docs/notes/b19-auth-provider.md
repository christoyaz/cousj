# b19-auth-provider

The console's AuthProvider (B19 part 4a, the first of two parts of the sign-in: the provider, then `/login` and
`/auth/callback`).

## CHANGELOG

### Added

- B19 part 4a: the console's AuthProvider, outside the router: it starts the PKCE sign-in at the IdP named by
  `get_public_config()`, finishes the callback's code exchange (the verifiers are cleared whatever the outcome, the
  provider's tokens are never read), reads `admin_whoami()`, starts the staff session and signs this tab out locally.

## AI-USAGE

| Date            | Step | What was done                                                                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| Thu 17 Dec 2026 | B19  | Cloud thread (Claude Sonnet): the AuthProvider and its tests (tests first), two review rounds and a security review of the diff. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 17 Dec 2026 | B19 | Decided by Claude (technical; B19 part 4a). The AuthProvider sits above `PublicConfigGate`, because a sign-out clears the query cache (06 §4.4) and the gate may then read `get_public_config()` again and unmount what it holds at its next render. The provider's auth listener reads only an event's name, never its session, which carries the provider's tokens. A staff call that a sign-out overtook keeps nothing. | 06 §4.3, §4.4    |
