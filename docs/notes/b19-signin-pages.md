# b19-signin-pages

The console's `/login` and `/auth/callback` pages (B19 part 4b, the second of two parts of the sign-in).

## CHANGELOG

### Added

- B19 part 4b: the console's sign-in pages. `/login` has one "Sign in with your USJ account" button (the IdP comes from
  `get_public_config()`), and `/auth/callback` takes the code out of the address bar, exchanges it once, clears the PKCE
  verifiers whatever happens and sends the member to the Overview, `/no-access` or `/mfa` (those two pages follow).

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B19  | Cloud thread (Claude Sonnet): the login and callback pages and their tests (tests first; the callback runs over the real supabase-js), two guard tests for the AuthProvider. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B19 | Decided by Claude (technical; B19 part 4b). The callback reads the code once and replaces the address with its bare path before anything else; it exchanges the code once even under React StrictMode; an IdP `error_description` is dropped unread. A member with no staff access (no role, or a restricted account) is signed out of this tab by the callback itself, after it has moved them to `/no-access` (06 §4.2 step 5). `/login?reason=` shows one of four fixed sentences and nothing else from the URL. | 06 §4.2, §4.6    |
