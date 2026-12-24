# b101-pool-idle

B101, from the staging read runs: PostgREST keeps its idle database connections for up to 30 minutes, so the first search after a quiet half minute does not pay a new connection. One environment line of the `rest` service in the compose override, `rest` added to the restart of `deploy.sh` and of its rollback (a release recreates `db`, and kept connections would be dead at the smoke test), tests, one design line. Measured locally only, on PostgREST v16.6 (staging runs v14.18) and with 20 searches at once; the evidence is in evidence/load/2026-12-24-staging-reads.md of the B101 part-2 branch. Not proven on staging: the 2.06 s search of the second run was not reproduced (local maximum 361 ms), and the Edge Function's own cold start after idle (0.5 to 0.7 s seen on staging) is not touched by this; a repeat run through the function will show what is left.

The deploy that lands this still runs the OLD `deploy.sh` (the host takes the new one from the second deploy after it lands). It is safe: `docker compose config --hash rest` on main's compose and on this branch's, with fictitious placeholder values for every variable, gives 9901225b8… before and 7a907b658… after, so the old script's `up -d --wait --remove-orphans`, which runs after `db` is up and before the smoke test, recreates `rest` with a fresh pool; `db` is recreated by every release folder, `auth` is unchanged (00c0846d…). The order is the same in the old script and the new one (the diff leaves the `up` lines alone); the host test pins it in the new one.

## CHANGELOG

### Changed

- PostgREST (staging and production stack): idle database connections are kept for 30 minutes (`PGRST_DB_POOL_MAX_IDLETIME=1800`) instead of closed after 30 s, which made searches that met a closed pool slower (locally 187 to 265 ms instead of 20 to 50 ms for 20 at once); deploy and rollback restart PostgREST after the database; switch off by removing the line.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): PostgREST pool idle time, found with the staging read runs. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full                                 |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Thu 24 Dec 2026 | B101 | Decided by Claude, for the student's yes: keep PostgREST's idle connections for 30 minutes rather than ping the search every minute (a ping needs a token and writes a rate-limit row; this needs neither and costs at most 10 idle backends), and restart `rest` in deploy and rollback so dead connections never meet the smoke test. Proven on a local copy of PostgREST v16.6, not on staging. | docs/design/01-architecture.md §15 (Connections) |
