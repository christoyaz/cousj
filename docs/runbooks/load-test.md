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

Never without Christo knowing of the run first. Then: `--target https://api.cousj-staging.duckdns.org --staging`
(add `--profile peak --full` for the design load), from the PC's own network, never through a tunnel (01 §5.6.3).
Record the run in `evidence/load/<date>/` (the k6 summary, the host size) and the measured profile in the STI sheet.

## What this part does not cover yet

The signed-in steps (search, request, accept, chat), the Realtime connections and the `EXPLAIN` plans of 09 §4.13.
