# b101-load-test-local-runs

B101, part 2: the signed-in morning peak, the Realtime connections, the live-location fan-out and the write path, run on the local stack with fictitious members and synthetic bulk data (design 09 §4.13, 01 §15). The numbers, the 4 vCPU machine they came from and what they do not prove are in `evidence/load/2026-12-23-local-run.md`. Nothing ran on staging and nothing in `supabase/` changed. Not proven: any figure on a staging-sized host; `create_ride_request` and the real route quote (they need OSRM); the live-location fan-out at the design rate, where Realtime dropped positions silently with `MessagePerSecondRateLimitReached` (see the evidence file).

## CHANGELOG

### Added

- B101: `node tools/load/run.ts` gains three scenarios, all local stack only: `signed-in` (search, home, account state and conversations by signed-in fictitious members), `realtime` (up to 2,000 held sockets joining their private user topic) and `live` (driver positions fanned out to three riders per session); `tools/load/tokens.ts` signs the demo members in and `tools/load/live.ts` plants and removes fictitious live sessions. `load/data/` holds the bulk data scripts and the pgbench script of the accept-and-chat write path.

## AI-USAGE

| Date            | Step | What was done                                                                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B101 | Cloud thread (Claude Sonnet): signed-in, Realtime and live-location k6 scenarios, token and session tools, local runs, evidence. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full                      |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Wed 23 Dec 2026 | B101 | Decided by Claude: the signed-in, Realtime and live scenarios run on the local stack only (the runner and each script refuse staging; a staging run waits for Christo); tokens are minted by tools/load/tokens.ts into a 0600 file outside the repository and mounted read-only; the search plan shows no missing index and no database change is proposed (the lever is noted in the evidence); the Realtime limit notes (concurrent users and events a second) are proposals only. | evidence/load/2026-12-23-local-run.md |

## steps-status

```yaml
steps:
  B101:
    status: in-progress
    notes: 'parts 1 and 2 built: the k6 runner with public, signed-in, Realtime and live scenarios, local runs recorded; open: a staging run (Christo knows first), the live-location fan-out at the design rate (Realtime drops positions near 30-40 a second), create_ride_request and the real quote, plans of the chat reads at scale'
```
