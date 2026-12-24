# b101-load-test-runner

B101, part 1: the load test's runner, its target guard and the public-config smoke scenario (design 09 §4.13). Not proven: the first two local runs of the cloud session were made before `--no-usage-report` existed, so k6 may have tried to send its usage report to Grafana; that session's network refuses unlisted hosts, so it most likely never left, but nobody checked. No run against staging, no signed-in scenario, no Realtime scenario yet.

## CHANGELOG

### Added

- B101: `node tools/load/run.ts` runs the k6 morning-peak script in its pinned container (ADR 0025) against the local stack, or against our own staging host with `--staging`. It refuses every other target, in the runner and again in the script; the default is a 20-second smoke, the design load needs `--full`. Part 1 calls the public config RPC; the signed-in steps and the Realtime connections come next. The `staging` profile is the one small run Christo allowed on staging (20 virtual users, 5 minutes, one request a second each, k6 aborts above 1 % errors); the runner refuses the backup window and the nightly, and `docker stop cousj-load-k6` stops it.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the load test runner, target guard, k6 smoke script, ADR 0025. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full              |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Wed 23 Dec 2026 | B101 | Decided by Claude: k6 2.4.0 in its container pinned by digest (ADR 0025); the runner and the script both refuse any target but the local stack and our own staging host, and staging needs `--staging`; the design load needs `--full`; the public key goes to the container by name only; the image digest lives in `tools/load/run.ts`, not in `images.lock`, so a deploy never pulls it. | docs/adr/0025-k6-load-test.md |

## steps-status

```yaml
steps:
  B101:
    status: in-progress
    notes: 'parts 1 and 2 built: the k6 runner with public, signed-in, Realtime and live scenarios, local runs and the small staging read runs recorded; open: the stepped first-search run on staging (5, 10, 20; waits for Christo), the live-location fan-out at the design rate (Realtime drops positions near 30-40 a second), create_ride_request and the real quote, plans of the chat reads at scale'
```
