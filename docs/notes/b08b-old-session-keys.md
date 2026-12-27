# b08b-old-session-keys

Issue #217: a session stored under supabase-js's old default key is removed at start-up.

## CHANGELOG

### Fixed

- B08b: a session a development phone kept under the old default storage key is removed when the app starts (#217).

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B08b | Cloud thread (Claude Sonnet): failing test first, then the removal for issue #217. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                      | Recorded in full |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B08b | Decided by Claude (#217): each start removes what is stored under the default key of this build's server host, never the pinned key. A session made against a host whose first label differs is not reached and stays sealed. | This note        |
