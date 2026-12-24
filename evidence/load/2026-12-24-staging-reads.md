# Staging read run, Thu 24 Dec 2026

One small run on our own staging host (design 09 §4.13, 08 §25.2), allowed by the student: 20 invented members (never a staff one) signed in once through the app's own flow, then 20 virtual users for 5 minutes, each member making one read every 4 seconds in turn (search, My trips, trip detail); reads only; k6 2.4.0 in its container from a cloud session about 115 ms from the host. The student watched the host's memory and processor over SSH.

Sign-in: all 20 members signed in on staging both times (01:20 to 01:21:44Z and 01:55Z), the first real sign-in on staging.

## Run 1: 01:34:52 to 01:36:37Z (stopped itself by its 1 % rule)

500 requests, 16 failed (3.2 %), all `search_trips`; search p95 3.03 s, median 139 ms; My trips and trip detail p95 258 ms. A staging deploy (started 01:33:58Z) overlapped the run: the host's load rose from 2.8 to 7.4 on 2 processors, memory stayed fine (lowest 3,933 MB available). The gate that looked for a running deploy missed a `pending` one (fixed). The log held no status codes then (fixed): the status of the 16 failures is not known.

## Run 2: 02:01:57 to 02:07:01Z (full 5 minutes, no deploy running or waiting at any poll)

|                          |                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| requests                 | 1,461 (4.8 a second), 0 failed, 1,460 checks all passed                                                                                                      |
| My trips and trip detail | p95 128 ms, max 172 ms                                                                                                                                       |
| search_trips             | median 121 ms, p90 135 ms, average 186 ms, p95 476 ms, max 2.06 s (target p95 under 300 ms: missed on the tail; the figures include about 115 ms of network) |

The slow tail (about 5 % of searches above 0.4 s) has no proven cause; it fits the 20 first searches of the members hitting cold caches, untested. The local stack with the same pattern: 1,500 turns, 0 failures, search p95 16.7 ms; 20 parallel clients in the database: 786 searches a second, 17 ms average. Role timeouts: `authenticated` 8 s, `anon` 3 s.

Not shown: any write path, any run above 20 users, the Realtime fan-out on staging.
