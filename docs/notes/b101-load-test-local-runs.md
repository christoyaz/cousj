# b101-load-test-local-runs

B101, part 2e: the records of the load runs, the runbook, and the stepped first-search script. The signed-in morning peak, the Realtime connections, the live-location fan-out and the write path ran on the local stack with fictitious members and synthetic bulk data (design 09 §4.13, 01 §15); the numbers, the 4 vCPU machine they came from and what they do not prove are in `evidence/load/2026-12-23-local-run.md`. Christo's small staging read runs of 24 Dec 2026 and the local tests of the same day (the database alone, the whole stack on 2 CPUs, PostgREST 16.6 and 14.18) are in `evidence/load/2026-12-24-staging-reads.md`, where run 3 carries a dated correction: three of the 20 first searches failed (500), not all 20. `tools/load/search-steps.ts` is the stepped first-search run (5, 10, 20, 20 again) that waits for Christo's go. Nothing in `supabase/` changed. Not proven: any figure on a staging-sized host; `create_ride_request` and the real route quote (they need OSRM); the live-location fan-out on a staging-sized host with other traffic (locally the design rate of 40 positions a second is carried in full once the counter's limit is 200; the edge is about 50 a second, and a crossed limit closes the riders' channels with a visible error: see the evidence file).

## CHANGELOG

### Added

- B101: the load test's records (`evidence/load/`) and runbook, and `node tools/load/search-steps.ts`, the stepped first-search run on our staging host: 5, 10 and 20 invented members search at once, then the same 20 again; it refuses anything but our staging API, a quiet hour (checked at the start, at the planned end and before every step) and a go flag, and stops when more than 1 % of the run's answers are not good.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the load runs' evidence, the runbook and the stepped first-search script of part 2. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full                      |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Wed 23 Dec 2026 | B101 | Decided by Claude: the Realtime and live scenarios run on the local stack only, and the signed-in one on staging only as the staging profile's reads (the runner and each script refuse the rest; every staging run waits for Christo's go and a start time he knows); tokens are minted by tools/load/tokens.ts into a 0600 file outside the repository and mounted read-only; the search plan shows no missing index and no database change is proposed (the lever is noted in the evidence); the Realtime limit notes (concurrent users and events a second) are proposals only. | evidence/load/2026-12-23-local-run.md |

## steps-status

```yaml
steps:
  B101:
    status: in-progress
    notes: 'parts 1 and 2 built: the k6 runner with public, signed-in, Realtime and live scenarios, local runs and the small staging read runs recorded; open: the stepped first-search run on staging (5, 10, 20; waits for Christo), the Realtime events limit for a design-rate load test on staging (its own branch), create_ride_request and the real quote, plans of the chat reads at scale'
```
