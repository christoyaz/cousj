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

## The signed-in scenarios (local stack only, part 2)

All of these run on the local stack with the demo's fictitious members; the runner refuses staging for them (a staging
run waits for Christo). The members' tokens last about an hour: mint them just before a run.

1. `pnpm demo:reset --target local` (the 40 demo members and 22 trips), then the bulk data, as the database owner:
   `docker exec -i supabase_db_cousj psql -U postgres -d postgres -v drivers=1200 -v days=7 < load/data/synthetic-trips.sql`
   (1,200 drivers, one trip each a day for 7 days = 8,400 scheduled trips; `-v drivers=4000 -v days=3` is 3.3 times the
   design's daily count). `load/data/synthetic-clean.sql` removes it again; `pnpm demo:reset --target local` also does.
2. `node tools/load/tokens.ts --out /tmp/tokens.json --count 40` signs the demo members in (the file must be outside the
   repository, mode 0600). It reaches Keycloak through 127.0.0.1 when the sandbox cannot resolve `sslip.io`.
3. Signed-in morning peak: `node tools/load/run.ts --target http://127.0.0.1:54321 --scenario signed-in --tokens /tmp/tokens.json`
   (`--profile peak --full` for the design load). The server's own search limit (60 in 10 minutes per member) answers some
   of a burst; they are counted as `rate_limited`, not as errors. To start a run clean:
   `delete from private.rate_limit_counters` as the owner.
4. Realtime connections: `--scenario realtime --tokens ...` (`--connections n`, at most 2,000; the local tenant allows 500
   concurrent users, as staging does: for more, raise the row for the run with `update _realtime.tenants set
max_concurrent_users = 2000 ...` as `supabase_admin`, and put it back with `node tools/realtime/tenant.ts`; restarting
   the Realtime container puts back the upstream defaults, so run `node tools/realtime/tenant.ts` after it).
5. Live-location fan-out: `node tools/load/live.ts plant --tokens /tmp/tokens.json --out /tmp/live.json` (7 sessions),
   then `--scenario live --tokens /tmp/tokens.json --live /tmp/live.json` (`--rate n` positions a second in; 40 is the
   design's), then `node tools/load/live.ts undo --live /tmp/live.json`.
6. The write path (accept, chat) runs on the database, not through PostgREST: load `load/data/synthetic-requests.sql`
   (`-v requests=3000`, after the trips), copy `load/data/write-path.pgbench` into the container and run
   `pgbench -U postgres -d postgres -n -f /tmp/wp.pgbench -c 20 -j 4 -t 150 -r -l`. It needs no routing service because the
   quotes are written as the owner. Reset the database after it (it leaves bookings, chats and audit rows).

What was measured, on what machine, and what it does not prove: `evidence/load/2026-12-23-local-run.md`.

## What this part does not cover yet

`create_ride_request` and the real route quote (they need OSRM), the Edge Functions, a run on staging or on a machine of
staging's size, and the `EXPLAIN` plans of the chat and notification reads on a large data set.
