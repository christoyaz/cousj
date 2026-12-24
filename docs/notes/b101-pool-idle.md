# b101-pool-idle

B101, from the staging read runs: PostgREST keeps its idle database connections for an hour, so the first search after a quiet half minute does not pay a new connection. Config only: one environment line of the `rest` service in the compose override, a guard test, one design line. Not proven on staging: the 2.06 s search of the second run was not reproduced (local maximum 361 ms), and the Edge Function's own cold start after idle (0.5 to 0.7 s seen on staging) is not touched by this; a repeat run through the function will show what is left.

## CHANGELOG

### Changed

- PostgREST (staging and production stack): idle database connections are kept for an hour (`PGRST_DB_POOL_MAX_IDLETIME=3600`) instead of closed after 30 s, which made a search after a quiet half minute 150 to 250 ms slower; switch off by removing the line.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): PostgREST pool idle time, found with the staging read runs. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                         | Recorded in full                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Thu 24 Dec 2026 | B101 | Decided by Claude, for the student's yes: keep PostgREST's idle connections for an hour rather than ping the search every minute (a ping needs a token and writes a rate-limit row; this needs neither and costs at most 10 idle backends). Proven on a local copy of PostgREST, not on staging. | docs/design/01-architecture.md §15 (Connections) |
