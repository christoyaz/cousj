# b55-deps-g-q

The grouped dependency pass before gate G-Q (B55): two console libraries and four transitive patches (Keycloak 26.8.3 is its own pull request).

## CHANGELOG

### Changed

- B55: the G-Q dependency pass: lucide-react 1.94.0, @tanstack/react-query 5.108.8 and four transitive patches (the console map library's style-spec and mlt, brace-expansion, magic-string); record in `evidence/deps/g-q.md`.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B55  | Cloud thread (Claude Sonnet 5.5): the G-Q dependency pass, its scan, checks and record. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                          | Ref                    |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Thu 24 Dec 2026 | B55 | Decided by Claude: the G-Q pass holds supabase-js 2.118.0, Playwright, eas-cli 28.2.0, the mobile app's own versions and the two majors, and leaves the Action pins as they are (a workflow change is its own critical pull request). The coordinator held supabase-js on 24 Dec because nothing is broken and it touches sign-in just before the final phone runs. Keycloak 26.8.3 goes in its own pull request. | `evidence/deps/g-q.md` |
