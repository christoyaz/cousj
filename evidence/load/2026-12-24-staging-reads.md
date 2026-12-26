# Staging read run, Thu 24 Dec 2026

**Runs 1 and 2 below searched through the direct `search_trips` RPC only; the app has used the `search-trips` Edge Function (with the RPC as fallback) since #784 landed at 01:41Z, so those two runs did not measure the function. Run 3 did.** One small run on our own staging host (design 09 §4.13, 08 §25.2), allowed by the student (23 Dec 2026; for the signed-in reads, confirmed by the student on 25 Dec 2026, 07:51Z): 20 invented members (never a staff one) signed in once through the app's own flow, then 20 virtual users for 5 minutes, each member making one read every 4 seconds in turn (search, My trips, trip detail); reads only; k6 2.4.0 in its container from a cloud session about 115 ms from the host. The student watched the host's memory and processor over SSH.

Sign-in: all 20 members signed in on staging both times (01:20 to 01:21:44Z and 01:55Z), the first real sign-in on staging.

## Run 1: 01:34:52 to 01:36:37Z (stopped itself by its 1 % rule)

500 requests, 16 failed (3.2 %), all `search_trips`; search p95 3.03 s, median 139 ms; My trips and trip detail p95 258 ms. A staging deploy (started 01:33:58Z) overlapped the run, which makes it the likely cause of the failures, not a proven one (run 2 is clean without a deploy, but nothing shows what the deploy did to the host beyond the load figures): the host's load rose from 2.8 to 7.4 on 2 processors, memory stayed fine (lowest 3,933 MB available). The gate that looked for a running deploy missed a `pending` one (fixed). The log held no status codes then (fixed): the status of the 16 failures is not known.

## Run 2: 02:01:57 to 02:07:01Z (full 5 minutes, no deploy running or waiting at any poll)

|                          |                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| requests                 | 1,461 (4.8 a second), 0 failed, 1,460 checks all passed                                                                                                      |
| My trips and trip detail | p95 128 ms, max 172 ms                                                                                                                                       |
| search_trips             | median 121 ms, p90 135 ms, average 186 ms, p95 476 ms, max 2.06 s (target p95 under 300 ms: missed on the tail; the figures include about 115 ms of network) |

The slow tail (about 5 % of searches above 0.4 s) has no proven cause; it fits the 20 first searches of the members hitting cold caches, untested. The local stack with the same pattern: 1,500 turns, 0 failures, search p95 16.7 ms; 20 parallel clients in the database: 786 searches a second, 17 ms average. Role timeouts: `authenticated` 8 s, `anon` 3 s.

Not shown: any write path, any run above 20 users, the Realtime fan-out on staging.

## The two search paths, one request at a time (Thu 24 Dec 2026, 02:11 to 02:14Z)

Since #784 (merged 01:41Z) the app calls the `search-trips` Edge Function first and reads the `search_trips` RPC only when the function fails or is not deployed (`packages/api-client/src/search.ts`); the load runs above measured the RPC alone. A throwaway script made 64 sequential read calls, a second apart, no deploy running, 5 invented members, same search for both paths. Times are seen from the cloud machine (about 115 ms of network included).

| Path     | first call of a member                                    | later calls (6 each)                   | after 90 s idle     |
| -------- | --------------------------------------------------------- | -------------------------------------- | ------------------- |
| function | 841 ms for the very first call of all, then 198 to 251 ms | 128 to 150 ms (median 131)             | 597 ms, then 210 ms |
| RPC      | 121 to 131 ms                                             | 119 to 134 ms, one 246 ms (median 121) | 206 ms, 191 ms      |

Reading: warm, the function costs about 10 ms more than the RPC. A cold function costs 0.5 to 0.7 s more (first ever call 841 ms, first call after 90 s idle 597 ms); the first call of each further member costs about 80 ms more on the function; the RPC after 90 s idle costs about 80 ms more. None of these is near 2 s, and no request in this test was above 841 ms. So the 2 s outlier and the 5 % tail of run 2 are not explained by sequential cold starts: the likeliest cause left is the 20 virtual users making their first search at the same instant (20 cold connections and plans at once), 4 % of the 487 searches, which fits p95 at the edge; not tested on staging. A local test after restarting the database and PostgREST: a first search 53 ms, later ones 5 to 17 ms.

The script now times each virtual user's first search apart from the later ones (`search_first_ms`, `search_later_ms`): one more short staging run would settle it.

## Why a first search is slow, reproduced locally (Thu 24 Dec 2026, 02:2xZ)

PostgREST closes a pooled database connection after 30 s idle (its `db-pool-max-idletime`, default 30 s), and a new connection compiles `search_trips` and loads its catalogs again. On the local stack, 20 members each searching at the same instant: right after a PostgREST restart 174 to 361 ms each (median 290); 3 s later 22 to 119 ms (median 53); after 45 s idle again 187 to 265 ms (median 253); 3 s later 17 to 67 ms. A copy of the same PostgREST with `PGRST_DB_POOL_MAX_IDLETIME=3600`: after 45 s idle 20 to 50 ms (median 38). In the 70-second local run after restarting the database and PostgREST, the 20 first searches took 160 to 284 ms (average 228 ms) against 3 to 15 ms (median 6) for the later ones. This reproduces the mechanism, not the single 2.06 s search of run 2: the local maximum was 361 ms, on a host with twice the processors and no network; whether a 2-processor host stretches 250 ms to 2 s is not shown. The function's own cold start (0.5 to 0.7 s after idle, seen on staging) could not be reproduced locally: the local stack does not serve the Edge Functions.

## Run 3: 04:57:36 to 04:57:50Z, through the search-trips function (stopped itself after about 12 s)

Conditions: the function path (the app's way since #784), 20 invented members, 2-minute limit, `PGRST_DB_POOL_MAX_IDLETIME` 1800 live since the 04:00Z deploy, the functions runtime restarted by the 04:19Z deploy and idle since, the #807 search migration live. Christo watched the host.

What the run printed: checks 66.66 % (20 of 60 failed), `http_req_failed` 4.91 % (3 of 61), search p95 2.84 s (min 1.14 s, median 1.96 s, max 2.85 s for the 20 first searches), My trips and trip detail p95 132 ms. It stopped itself on its own 1 % rule.

**Correction, Thu 24 Dec 2026 (05:07Z).** The first write-up of this run (in the thread and to the coordinator) said that all 20 first searches failed with 500. That was wrong. k6's own `http_req_failed` said 3 of 61 requests were not 200, and its log holds exactly three lines `search_trips answered 500: {"message":"internal"}`. The other 17 answers were 200. The script's check read the key `trips`, but the function answers `{mode, results}`, so it counted 17 good answers as failed checks: a bug in `load/k6/signed-in.js`, new that day and never run against the real function before. Fixed on this branch (`tripsOf` reads `results`; the test uses the real shape). The server's own log (read by Christo) agrees: 20 searches in one burst at 04:57:39Z, 14 answered 200 in 0.76 to 2.07 s, 3 answered 200 with estimates only (about 2.38 s), 3 answered 500 internal after 2.25 to 2.32 s; single searches a moment later took 13 and 27 ms.

Not proven: why the burst queued (two workers booted in 177 and 208 ms), and that the three 500s are the 2,000 ms `SEARCH_TIMEOUT_MS` in `search-trips/handler.ts`, whose catch turns any error into `internal`. The error text is not logged. Both are tested on separate branches before anything is changed.

## What a cold function costs one member, measured Thu 24 Dec 2026 (05:20 to 05:40Z, single searches, invented members)

Single `search-trips` calls through the function, one at a time (no burst), to see whether a cold function alone explains the 0.76 to 2.9 s answers of run 3.

| Case                                                                                                                                    | First search of the member                                            | Same member again | Another member, first call |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------- | -------------------------- |
| right after the 05:31Z deploy (deploy A ended 05:36:08Z)                                                                                | 592 ms                                                                | 144 ms            | 161 ms                     |
| right after the next deploy (ended 05:39:49Z)                                                                                           | 590 ms                                                                | 145 ms            | 157 ms                     |
| after 150 s idle, no warm-up call                                                                                                       | 883 ms and 664 ms                                                     |                   |                            |
| after 150 s idle, the anonymous warm-up (one POST each to search-trips and trip-quote with the publishable key: 401 and 401) 1 s before | 629 ms (one sample; the second round met the deploy and answered 503) | 152 ms            |                            |

Reading: one cold search costs about 0.45 s more than a warm one right after a deploy and about 0.5 to 0.7 s more after a quiet spell. The anonymous warm-up saved about a quarter second against the first idle sample (883 ms, 629 ms with the warm-up) but only about 35 ms against the other (664 ms), so one sample cannot say more than "some tens to a few hundred ms" (n = 1 each; the rest of the cold cost is the member's own database path, which a call with no member cannot warm). A cold function alone therefore does not explain 1.1 to 2.9 s for 20 searches: that needs the burst itself (20 simultaneous first calls queueing on 2 CPUs: the database, the router, or `trip-quote`'s refine), which only a stepped run (5, 10, 20 at once) or a local run on 2 CPUs can separate. Not proven.

## Local burst of first searches, database on 2 CPUs (Thu 24 Dec 2026, 06:50Z)

Question: which part bends when 5, 10 and 20 members search for the first time at once (order of 24 Dec, before any
new staging run). Method: the local stack's database container pinned to CPUs 0 and 1 (`docker update --cpuset-cpus`),
`pgbench` inside it, one new connection per member (a fresh backend: the plan is compiled on its first call), each
client calls `public.search_trips` as a different active invented member (role `authenticated`, jwt claims set first),
rate-limit counters emptied before every run. Cold = one call per new connection, three repeats; warm = six calls per
connection, calls 3 to 6 counted. Local data: 11 scheduled trips only. No PostgREST, no Edge Function, no OSRM in this
test: it measures the database part alone. The load generator shares the two CPUs, so the numbers lean pessimistic.

| clients at once | cold median (3 repeats) | cold max | warm median | warm max |
| --------------- | ----------------------- | -------- | ----------- | -------- |
| 5 on 2 CPUs     | 114 / 115 / 151 ms      | 161 ms   | 9 ms        | 26 ms    |
| 10 on 2 CPUs    | 313 / 244 / 317 ms      | 347 ms   | 22 ms       | 40 ms    |
| 20 on 2 CPUs    | 589 / 585 / 593 ms      | 635 ms   | 48 ms       | 107 ms   |
| 10 on 4 CPUs    | 132 / 148 / 119 ms      | 161 ms   | 12 ms       | 35 ms    |
| 20 on 4 CPUs    | 262 / 282 / 286 ms      | 302 ms   | 22 ms       | 53 ms    |

Reading: the database part bends in proportion to the clients and the CPUs: about 60 ms of processor per first call
(the added wall time per client on 2 CPUs is about 30 ms), so 20 first calls on 2 CPUs take about 0.6 s and halve on 4 CPUs; warm calls stay under 110 ms at 20. That is the whole of
the database's part and it does not reach the 1.1 to 2.9 s seen on staging at 04:57:39Z. The rest (about 1.5 s or more)
sits in what this test leaves out: the 10 or fewer PostgREST connections the 20 requests share, the Edge Function worker
starts, and the 20 trip-quote refines (one call each, one OSRM matrix per refine). Not separated yet; it needs the
function runtime and an OSRM answer locally, or a stepped staging run.

### Same test through the Edge Function, whole local stack on 2 CPUs (Thu 24 Dec 2026, 07:05Z)

Setup: every `supabase_*` container (database, PostgREST v16.6 with its default pool of 10, Kong, GoTrue, the Edge Runtime
v1.79.5 started by `supabase functions serve` from a clean checkout of main d12c4184) pinned to CPUs 0 and 1; the
load generator (Node, 20 invented members' real local tokens) pinned to CPUs 2 and 3. Routing is off (no OSRM). Before each
cold run: rate-limit rows cleared, PostgREST restarted, the functions runtime started again (new workers). The call is
`POST /functions/v1/search-trips`, the way the app sends it. "With refine" is main as it is: after the search the
function makes one `trip-quote` call with `mode: 'refine'`, which answers 400 `invalid_input` today (that mode is not in
trip-quote yet), so the search ends as `estimates_only`. "Without refine" is the same code with that one call removed
(local copy, not committed). Three cold repeats per size, then the same burst again (warm).

| clients at once | with refine, cold (median of each repeat) | max | without refine, cold | max | warm, with / without |
| --------------- | ----------------------------------------- | --- | -------------------- | --- | -------------------- |
| 5               | 403 / 440 / 398 ms                        | 453 | 368 / 374 / 431 ms   | 457 | 88 / 70 ms           |
| 10              | 530 / 543 / 569 ms                        | 641 | 396 / 540 / 479 ms   | 591 | 114 / 110 ms         |
| 20              | 773 / 751 / 764 ms                        | 917 | 731 / 620 / 584 ms   | 848 | 260 / 168 ms         |

Reading: 20 first searches through the function take about 0.75 s in the middle and 0.9 s at the end with the refine
call, and about 0.65 s and 0.85 s without it. So the call that can only fail today costs about 0.1 s here, a sixth of
the time: real, small, and not the cause of 1.1 to 2.9 s. This whole stack, on 2 CPUs, never gets near the 2,000 ms limit
that cut three searches on staging, so this test does not reproduce the staging burst. What it leaves out: Envoy and the
router's JWT check, the host's slower shared CPUs, PostgREST v14.18 (staging) instead of v16.6, the network, and the
other containers on that host. Only a stepped staging run can show those.

Rerun with PostgREST v14.18 (the version staging runs), the same stack, 3 cold repeats: 5 clients 436 / 491 / 575 ms,
10 clients 726 / 477 / 600 ms, 20 clients 439 / 492 / 533 ms (max 637 ms), warm 20 clients 216 ms. Not slower than v16.6 (at 20 clients
about a third faster, 0.44 to 0.53 s against 0.75 to 0.77 s; a single sample each, so no more than "not worse"):
the PostgREST version is not what makes staging slower than this test.

**Correction, Sat 26 Dec 2026 (read from the code and the log counts above, not measured).** With routing off,
`search-trips` logs `ok` only when the search returned no rows. So in run 3, 14 of the 17 searches answered 200 matched
no trip; only 3 (`with estimates only`) returned one. How many rows the searches of runs 1 and 2 and of the one-at-a-time
calls returned was not recorded. These times are not shown to be those of searches that found trips.
