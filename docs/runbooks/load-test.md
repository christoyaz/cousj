# Load test (B101)

The k6 morning-peak test (design 09 §4.13, 01 §15.1). ADR 0032 says why k6 and why only our own hosts (k6 follows no redirect and sends no usage report).

## Run it on the local stack

1. `pnpm dev:up` (the local stack must answer on `http://127.0.0.1:54321`).
2. Put the stack's public key (the `ANON_KEY` of `pnpm exec supabase status -o env`, the one the app carries) in the
   environment as `COUSJ_LOAD_APIKEY`. It is not a secret; the runner never prints it and passes it to the container
   by name.
3. `node tools/load/run.ts --target http://127.0.0.1:54321` is the 20-second smoke (5 requests a second).
   `--profile peak --full` is the design load (about 10 a second, a burst of 100); only on a machine with room.

The runner refuses any target but the local stack and our staging host, before Docker starts.

## Staging

Never without Christo knowing of the run first; the one small run he allowed (23 Dec 2026, the signed-in reads confirmed
25 Dec 2026) is the `staging` profile, and he confirms the quiet moment on the day: nothing runs on staging before that. It is **20 virtual users for 5 minutes**, and it comes in two forms:

- **Signed-in reads (the one planned):** 20 different fictitious member personas (never a staff, banned or suspended one)
  are signed in once, 3 seconds apart, before the 5 minutes; then each user makes one read every 4 seconds in turn: search,
  My trips, trip detail (of the first trip in its own My trips answer). About 5 requests a second in all, 25 searches a member
  (the limit is 60 in 10 minutes). Reads only: no request, seat, message or position.
- **Public config only:** `--scenario public` (the default): one call a second for each of the 20 users.

k6 ends either by itself when more than 1 % of the requests (or of the checks) fail, counted over the run so far and not
before its first 10 s; a request that gets no answer fails after 5 s, so a hung host trips it within about 20 s. The person
watching the host's memory also stops it. The runner accepts no other profile on staging.

Before it starts: (1) read the deploy workflow, no `deploy-staging` run in progress
(in **all five** states a run can wait in: `for s in in_progress queued pending waiting requested; do gh api "repos/christoyaz/cousj/actions/workflows/deploy-staging.yml/runs?status=$s&per_page=5" --jq '.total_count'; done` must print five zeros;
a deploy that is only `pending` starts within seconds, and a deploy overlapping the run turns its numbers into a deploy's, as the
first run of 24 Dec 2026 showed: the host's load rose from 2.8 to 7.4 on 2 processors and 16 searches failed) and none waiting; the
runner refuses 00:00 to 01:20 UTC (the host's backup, with room for the run's 5 and a half minutes) and 03:30 to 04:45 UTC
(the nightly); (2) someone watches the host's free memory and says stop under 1 GB (k6 cannot see it); (3) the staging public
key (public by design: the staging console's `/config.js` carries it) is in a file outside the repository, mode 0600.

Steps (the key stays in the environment, never on a command line):

1. `read -rs COUSJ_LOAD_APIKEY < /tmp/lt/staging-key; export COUSJ_LOAD_APIKEY` (a `;`, not `&&`: a key file without a final newline makes `read` return 1, and `&&` would then skip the export; the key is never on a command line)
2. `node tools/load/tokens.ts --api https://api.cousj-staging.duckdns.org --out /tmp/lt/staging-tokens.json --count 20`
   (the minter's every hop stays on our staging API and identity provider; the sign-in is the app's own PKCE flow).
   It signs in with the public demo password of the repository. If staging's members have another one the minter stops
   at the first member with "the login was not accepted: stop and tell the student": stop and tell Christo, who types
   the right one; no session asks for it, and nothing retries or tries another.
3. Start (the runner deletes the token file when the run is over, whatever the result, and says so loudly if it cannot; a
   run refused before it begins leaves the file for the next try): `node tools/load/run.ts --target https://api.cousj-staging.duckdns.org --staging --profile staging --scenario signed-in --tokens /tmp/lt/staging-tokens.json`
   `--minutes 2` makes it 2 minutes (1 to 5 whole minutes, never longer; the 24 Dec repeat). Its search goes through the
   `search-trips` Edge Function, as the app does since #784, with each member's first search timed apart from the later ones
   (`search_first_ms`, `search_later_ms`).
4. Stop at once: `docker stop cousj-load-k6`, or Ctrl-C (the runner finishes, deletes the token file and exits 1; do not use
   `kill <pid>` on the runner while it pulls the image, that does not stop the run that follows).

In a cloud session whose network puts its own certificate authority in the path, k6's container does not trust it
(`x509: certificate signed by unknown authority`): set `COUSJ_LOAD_CA_FILE` to the absolute path of that authority's PEM
file; the runner adds it to the container's trust, and verification stays on. A failed answer is written to k6's log with its
status and the first 120 characters of its error body.

Run it from a machine that is not the host, never through a tunnel (01 §5.6.3). Record the run in `evidence/load/<date>/` (the
k6 summary, the host size) and the measured profile in the STI sheet. The runner refuses `--profile peak` on staging until
Christo allows that size and the runner is changed.

## The stepped first-search run (staging; waits for Christo's go; run once, 26 Dec 2026)

What it answers: how much a member's first search costs when 5, 10 and then 20 members search at once, and which part of the
host bends. `tools/load/search-steps.ts`: 5 members search at once, 150 s of quiet, 10 at once, 150 s of quiet, 20 at once, 10 s,
the same 20 again (the warm reading); about 5 and a half minutes. One search per member per step, to the `search-trips` function as the
app does. Before step 1 the last member of the file makes one search: with no good answer, or no trip in it, no step starts
(the matching demo trip is dated the day after a demo reset, so reset the data the same Beirut day). Each step prints how
many of its searches returned a trip and stops if none did; a driver does not see their own trip, so one short of the step
size is expected. It refuses anything but `https://api.cousj-staging.duckdns.org`, the backup and nightly windows, a token file inside
the repository, fewer than 20 members and any member who is not an invented demo persona, and it needs `COUSJ_STEPS_GO=yes`
(set only after the coordinator and Christo said go, with the start time told to Christo first). It looks at the clock before every step and halts if a quiet window has begun, refuses a start whose end would reach
one, stops when more than 1 % of the answers of the run so far (from 10 answers) were not a good 200, or at once when a whole
step failed, follows no redirect, and prints times and counts only (never a message from a server or a library).

1. The same "before it starts" list as above (no deploy in any of the five states, free memory watched).
2. `node tools/load/tokens.ts --api https://api.cousj-staging.duckdns.org --out /tmp/lt/staging-tokens.json --count 20`
3. `read -rs COUSJ_LOAD_APIKEY < /tmp/lt/staging-key; export COUSJ_LOAD_APIKEY` (a `;`, not `&&`: a key file without a final newline makes `read` return 1, and `&&` would then skip the export), then `COUSJ_STEPS_GO=yes node tools/load/search-steps.ts --api https://api.cousj-staging.duckdns.org --tokens /tmp/lt/staging-tokens.json`

On the host, four windows, started before step 1; the markers are the step start and end times the script prints:

- the functions log with times, `docker compose logs -f --timestamps functions | grep -E "search-trips|trip-quote"`: per step,
  the outcomes (`ok`, `ok_estimates_only`, `upstream_timeout 504`, `internal 500`) and the first and last line;
- `docker stats --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}'` (db, rest, functions, api-gw): which container reaches its CPUs;
- `vmstat -t 1`: the `free` column. Google's memory balloon takes about 3 GB for some seconds roughly every 10 minutes; a dip of
  that size during a step means the step met one, so note it beside the step;
- the database, as its owner: `select pg_stat_statements_reset();` once before step 1, then after each step
  `select calls, round(mean_exec_time) mean_ms, round(max_exec_time) max_ms from pg_stat_statements where query ilike '%search_trips%' order by calls desc limit 3;`
  and, the moment a step starts, `select state, count(*) from pg_stat_activity where application_name ilike '%postgrest%' group by 1;`.

Method limits: the members are the first 5, 10 and 20 of one file, so 5 of the 10 in step 2 and 10 of the 20 in step 3 have
searched before; the pool's idle time on staging is far above the 150 s of quiet, so PostgREST's connections stay open.
Step 3 is therefore not 20 cold first searches: compare it with step 1 for the size of a burst, with run 3 for the cold
cost only with that in mind. The script prints each step as it starts and ends; stop it with Ctrl-C or `kill` (the tool deletes
the token file first and ends with exit 1) and nothing else is running on the host side. It deletes the token file when
it is over, after a good run, a stopped run or a thrown request; a run refused before it begins keeps it.

Reading: a client maximum far above the database's max_ms means the wait is in the pool, the function or the gateway (the
first two windows say which); step 3 slower than step 1 by about the number of members is a queue on 2 CPUs; a fast step 4 is
first-call cost (plan, worker, connection). The local reference, the whole stack on 2 CPUs, is in
`evidence/load/2026-12-24-staging-reads.md`: 20 first searches took a median of 0.44 to 0.77 s (largest 0.92 s) there, against 1.14 to 2.85 s as the client saw them on staging at 04:57Z (0.76 to 2.9 s in the server's log). Added Sat 26 Dec 2026: most of those searches matched no trip (correction in that file).

Run once on 26 Dec 2026 (55 searches, none failed; medians 733, 799, 1,446 and 590 ms): `evidence/load/2026-12-26-staging-stepped-search.md`. The student's PC manager decided not to run it again without a new reason. **Its searches matched no trip** (the dated correction in that file), so its
times are those of an empty search. Before another run: reset the demo on staging that day, so that tomorrow's trip the
tool searches for exists, and check that one search returns at least one row.

## The signed-in scenarios (local stack; on staging only the small run above)

All of these run on the local stack with the demo's fictitious members. On staging only the signed-in reads of the
staging profile above run; the Realtime and live scenarios and the bulk data are refused there. The members' tokens last about an hour: mint them just before a run.

1. `pnpm demo:reset --target local` (the 40 demo members and 22 trips), then the bulk data, as the database owner:
   `docker exec -i supabase_db_cousj psql -U postgres -d postgres -v drivers=1200 -v days=7 < load/data/synthetic-trips.sql`
   (1,200 drivers, one trip each a day for 7 days = 8,400 scheduled trips; `-v drivers=4000 -v days=3` is 3.3 times the
   design's daily count). `load/data/synthetic-clean.sql` removes it again; `pnpm demo:reset --target local` also does.
2. `node tools/load/tokens.ts --out /tmp/tokens.json --count 35` (35 is the most; 20 on staging) signs the demo members in (the file must be outside the
   repository, mode 0600). It reaches Keycloak through 127.0.0.1 when the sandbox cannot resolve `sslip.io`.
3. Signed-in morning peak: `node tools/load/run.ts --target http://127.0.0.1:54321 --scenario signed-in --tokens /tmp/tokens.json`
   (`--profile peak --full` for the design load). The server's own search limit (60 in 10 minutes per member) answers some
   of a burst; they are counted as `rate_limited`, not as errors. To start a run clean:
   `delete from private.rate_limit_counters` as the owner.
4. Realtime connections: `--scenario realtime --tokens ...` (`--connections n`, at most 2,000; the local tenant allows 500
   concurrent users, as staging does: for more, raise the row for the run with `update _realtime.tenants set
max_concurrent_users = 2000 ...` as `supabase_admin`, and put it back with `node tools/realtime/tenant.ts`; restarting
   the Realtime container puts back the upstream defaults, so run `node tools/realtime/tenant.ts` after it).
5. Live-location fan-out: `node tools/load/live.ts plant --tokens /tmp/tokens.json --out /tmp/live.json` (one driver and three riders for each session: as many
   sessions as the token file's members allow, at most `--sessions`, 7 if not given; it prints how many it planted, and
   the run takes the count from the file),
   then `--scenario live --tokens /tmp/tokens.json --live /tmp/live.json` (`--rate n` positions a second in; 40 is the
   design's), then `node tools/load/live.ts undo --live /tmp/live.json`, and delete the sessions file by hand (undo says so). A rider counts
   as complete from 90 % of the positions of the run, so a run can hide up to the last 10 % of lost positions: quote the
   run's `pos_sent` and the riders' received counts in the evidence, not only "passed". The Realtime and live scenarios
   are refused on staging.
6. The write path (accept, chat) runs on the database, not through PostgREST: load `load/data/synthetic-requests.sql`
   (`-v requests=3000`, after the trips), copy `load/data/write-path.pgbench` into the container and run
   `pgbench -U postgres -d postgres -n -f /tmp/wp.pgbench -c 20 -j 4 -t 150 -r -l`. It needs no routing service because the
   quotes are written as the owner. Reset the database after it (it leaves bookings, chats and audit rows).

What was measured, on what machine, and what it does not prove: `evidence/load/2026-12-23-local-run.md`.

## What this part does not cover yet

`create_ride_request` and the real route quote (they need OSRM), the Edge Functions other than the `search-trips` reads of
the 24 Dec staging runs, any staging run beyond the small read run, and the `EXPLAIN` plans of the chat and notification reads on a large data set.
