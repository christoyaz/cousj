# b50-pt-surface

B50, the next group of the attack list: PT-AUTHZ-01 (no session: every table, view, RPC, Edge Function, private
Realtime topic and Storage) and PT-EF-01 (a token nobody signed, a user id in the body, a forged internal wake).

## CHANGELOG

### Added

- Attack tests for calls with no session and for the Edge Functions' token checks.

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): no-session and Edge Function token attacks. |
