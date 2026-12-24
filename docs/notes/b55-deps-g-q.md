# b55-deps-g-q

The grouped dependency pass before gate G-Q (B55): one console library, two transitive libraries, Keycloak 26.8.3.

## CHANGELOG

### Changed

- B55: the G-Q dependency pass: lucide-react 1.94.0, brace-expansion 5.1.6, magic-string 1.5.1 and Keycloak 26.8.3
  (by digest in `images.lock`); record in `evidence/deps/g-q.md`.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B55  | Cloud thread (Claude Sonnet 5.5): the G-Q dependency pass, its scan, checks and record. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                          | Ref                    |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Thu 24 Dec 2026 | B55 | Decided by Claude: the G-Q pass holds supabase-js 2.118.0, Playwright, eas-cli 28.2.0, the mobile set and the two majors, moves Keycloak to 26.8.3 (not 26.8.4, under 7 days) and leaves Action pins as they are. | `evidence/deps/g-q.md` |
