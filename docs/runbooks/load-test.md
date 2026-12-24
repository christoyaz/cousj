# Load test (B101)

The k6 morning-peak test (design 09 §4.13, 01 §15.1). ADR 0025 says why k6 and why only our own hosts (k6 follows no redirect and sends no usage report).

## Run it on the local stack

1. `pnpm dev:up` (the local stack must answer on `http://127.0.0.1:54321`).
2. Put the stack's public key (the `ANON_KEY` of `pnpm exec supabase status -o env`, the one the app carries) in the
   environment as `COUSJ_LOAD_APIKEY`. It is not a secret; the runner never prints it and passes it to the container
   by name.
3. `node tools/load/run.ts --target http://127.0.0.1:54321` is the 20-second smoke (5 requests a second).
   `--profile peak --full` is the design load (about 10 a second, a burst of 100); only on a machine with room.

The runner refuses any target but the local stack and our staging host, before Docker starts.

## Staging

Never without Christo knowing of the run first; the one small run he allowed (23 Dec 2026) is the `staging` profile: **20
virtual users for 5 minutes, one request a second each, the public config call only** (the signed-in scenarios are
local-only). k6 ends it by itself when more than 1 % of the requests (or of the checks) fail, counted over the run so far and not before its first 10 s, and a request that gets no answer fails after 5 s; a hung host can still take about 20 s to trip it, so the person watching also stops it. The runner accepts no other profile on staging. Before it starts:

1. Read the deploy workflow: no `deploy-staging` run in progress (`gh api repos/christoyaz/cousj/actions/workflows/deploy-staging.yml/runs?status=in_progress`),
   and none queued soon; the runner refuses 00:00 to 01:20 UTC (the host's backup, with room for the run's 5 and a half minutes) and 03:30 to 04:45 UTC (the nightly).
2. Someone watches the host's free memory and stops the run under 1 GB (k6 cannot see it).

Start (one command): `COUSJ_LOAD_APIKEY=<the public key> node tools/load/run.ts --target https://api.cousj-staging.duckdns.org --staging --profile staging`.
Stop at once (one command): `docker stop cousj-load-k6`.
Run it from the PC's own network, never through a tunnel (01 §5.6.3); the runner refuses `--profile peak` on staging until Christo allows that size and the runner is changed. Record the run in `evidence/load/<date>/` (the k6 summary, the host size) and the measured profile in
the STI sheet.

## What this part does not cover yet

The signed-in steps (search, request, accept, chat), the Realtime connections and the `EXPLAIN` plans of 09 §4.13.
