# b101-load-test-runner

B101, part 1b: the load test's runner (design 09 §4.13); the target guard, the k6 script and ADR 0032 landed in part 1a (note b101-load-guard). Not proven: the first two local runs of the cloud session were made before `--no-usage-report` existed, so k6 may have tried to send its usage report to Grafana; that session's network refuses unlisted hosts, so it most likely never left, but nobody checked. No run against staging, no signed-in scenario, no Realtime scenario yet.

## CHANGELOG

### Added

- B101: `node tools/load/run.ts` runs the k6 morning-peak script in its pinned container (ADR 0032) against the local stack, or against our own staging host with `--staging`. It checks the target first with the part 1a guard; the default is a 20-second smoke, the design load needs `--full`; every Docker call names the default context and has a time limit (a run that times out is stopped by name, no other failure stops a run). The scenario calls the public config RPC; the signed-in steps and the Realtime connections come next. The `staging` profile is the one small run Christo allowed on staging (20 virtual users, 5 minutes, one request a second each, k6 aborts above 1 % errors); the runner refuses the backup window and the nightly, and `docker stop cousj-load-k6` stops it.

## AI-USAGE

| Date            | Step | What was done                                                                                                 |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the load test runner (target check, quiet hours, Docker call order and limits). |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Recorded in full              |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Wed 23 Dec 2026 | B101 | Decided by Claude: k6 2.4.0 in its container pinned by digest (ADR 0032); the runner refuses a staging run without `--staging`, outside the quiet hours (checked again after the image pull), and a Docker that is not this machine (remote `DOCKER_HOST`, other context); the design load needs `--full`; the public key goes to the container by name only; the image digest lives in `tools/load/run.ts`, not in `images.lock`, so a deploy never pulls it. | docs/adr/0032-k6-load-test.md |

## steps-status

```yaml
steps:
  B101:
    status: in-progress
    notes: 'part 1 landed: the k6 runner, the own-hosts-only guard, the k6 script and a public-config smoke on the local stack; open: the signed-in morning peak, Realtime connections, EXPLAIN plans, a staging run (Christo knows first)'
```
