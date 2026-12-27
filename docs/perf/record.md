# The speed targets: what is measured, and what is not

The speed targets the design names (05 §16, 04 §2.8, 01 §15.3 and AC-ARCH-7, 09 §4.13), with what the repository holds
for each on Sun 27 Dec 2026. A local figure shows that the code is not slow by itself; it does **not** meet a target set
for a phone, for staging or under load, and no row is marked met on the strength of one.

## Missed

| Target                                              | Figure                                                                                                       | Where it comes from                                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Search p95 < 300 ms under load (01 §15.3, 09 §4.13) | staging: 476 ms (run 2 of 24 Dec, the database call, network included), **before that day's connection fix** | [staging reads](../../evidence/load/2026-12-24-staging-reads.md)                                                                       |
| App JavaScript ≤ 6 MB (05 §16)                      | 8,217,598 B (27 Dec, main 864ea893c), over by 2,217,598 B; the student keeps it as missed                    | [bundle run](../../evidence/perf/2026-12-27/bundle-size.txt), [baseline.md](baseline.md); growth over the CI baseline is checked in CI |
| OSRM `/table`, 61 points, p95 ≤ 100 ms (04 §2.8)    | 130 ms **on the graph's build machine**, not on the staging host                                             | [routing chapter](../td/09-matching-maps-routing.md), graph of 26 Dec                                                                  |

A likely reason for the search figure, reproduced here on 27 Dec and not proven on staging: a new database connection
pays for its first search (55 to 74 ms against 8 to 13 ms on an open one, one at a time), and 20 new ones at once on 4
CPUs took 175 to 859 ms each, without HTTP or PostgREST, whose pool holds at most 10
([first-call run](../../evidence/perf/2026-12-27/search-first-call.txt)). Staging then closed idle connections after
30 s; since later on 24 Dec it keeps them 30 minutes (`PGRST_DB_POOL_MAX_IDLETIME`, `infra/compose`). Its p95 under load
has not been re-measured since (the [26 Dec run](../../evidence/load/2026-12-26-staging-stepped-search.md) gives a mean
of 78 ms over 55 `search_trips` calls, all returning no trips, no p95; through the `search-trips` function, with the
fix live, 20 first searches still took p95 2.84 s on 24 Dec), so the row stays missed; no further change is proposed before that run.

Locally under load the search p95 was 20, 32 and 85 ms (1,200 to 12,000 trips, ramp to 100 requests/s); the search
limit refused many of those searches, so the percentiles cover only the first 17.6 s of the burst
([local load runs](../../evidence/load/2026-12-23-local-run.md) §1). The `search-trips` function, which the app now calls,
is slower than the database call measured above.

## Measured (locally, unless the row says staging)

| Target                                                        | Figure                                                                                                                                                                                                                                                                 | Where it comes from                                                                             | Verdict                                                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `search_trips` p95 ≤ 50 ms at 2,000 scheduled trips (04 §2.8) | p95 4.8 to 26 ms                                                                                                                                                                                                                                                       | [matching.md](matching.md)                                                                      | met locally, not by the design's own data set                                            |
| Database calls p95 < 500 ms (09 §4.13); error rate < 0.5 %    | under load: all calls p95 17 to 71 ms, no error; one caller: six reads p95 5 to 13 ms; on staging, My trips and trip detail p95 128 to 258 ms (24 Dec, network included), one full run with 0 of 1,461 failed, two others stopped themselves at 3.2 % and 4.9 % failed | local load runs §1; staging reads; [27 Dec runs](../../evidence/perf/2026-12-27/speed-runs.txt) | reads within it; writes on staging not measured; error rate on staging mixed             |
| Chat: send to shown ≤ 2 s p95 (05 §16)                        | at most 25 to 29 ms (send, event, the other side's read), 15 sends a run                                                                                                                                                                                               | 27 Dec runs                                                                                     | server part only; the two phones not shown                                               |
| Realtime join < 1 s (01 §15.3)                                | 2,000 sockets, join p95 5 ms, with the pilot's limit set locally; 500 sockets at staging's limit, p95 7 ms; one member, p95 12 to 15 ms                                                                                                                                | local load runs §4; 27 Dec runs                                                                 | local only; the sockets' hold was not checked                                            |
| Live car ≤ 3 s p95 (05 §16), the server's part                | 40 positions a second delivered, p95 4 ms, with the event limit at 200                                                                                                                                                                                                 | local load runs §5                                                                              | server part only                                                                         |
| A database event reaches a subscriber (notifications, chat)   | p50 3.3 ms, p95 4.8 ms, 100 messages                                                                                                                                                                                                                                   | `tools/realtime/user-topic.int.test.ts`, 27 Dec                                                 | server part only                                                                         |
| `search-trips` end to end p95 ≤ 800 ms, warm (04 §2.8)        | staging: warm single calls 128 to 150 ms (24 Dec); 20 first searches at once p95 2.84 s with 3 failures (24 Dec, run 3); bursts of 5 to 20 on 26 Dec, median 590 to 1,446 ms, max 1,620 ms, and the warm repeat of 20 had a p95 of about 890 ms with nothing found     | staging reads; [26 Dec run](../../evidence/load/2026-12-26-staging-stepped-search.md)           | **over the target in bursts**; the design's 20 searches/s run with matches is still owed |
| OSRM route p95 < 500 ms, memory < 1.5 GB (04 §3)              | p95 59 ms on the build machine; 198 MiB held on staging                                                                                                                                                                                                                | routing chapter                                                                                 | memory met; route time on the host not shown                                             |

The 27 Dec runs: a Linux cloud machine with 4 CPU cores, the demo data (fictitious), no network between caller and
server, one caller at a time, each read's first call left out. With 15 or 20 samples (`send_message`, chat,
`search_passenger_requests`) the figure called p95 in the file is the slowest one.

## Not measured: needs staging

| Target                                                                                                            | What it takes                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `search-trips` p95 ≤ 800 ms with matches, 20 searches/s (04 §2.8)                                                 | reset demo data, then a load run with the host watched (the PC manager's yes) |
| Driver-side pins with refinement p95 ≤ 800 ms (04 §2.8)                                                           | the same kind of run                                                          |
| OSRM `/table` and route p95 on the host                                                                           | a timed run on the host                                                       |
| 100 requests/s with 2,000 Realtime connections together, publish p95 < 500 ms, no 5xx, no deadlock (01 §15.3, 09) | a larger run than any allowed so far (ADR 0032)                               |

## Not measured: needs a phone

| Target (05 §16 unless said)                                               | How it is measured                         |
| ------------------------------------------------------------------------- | ------------------------------------------ |
| Cold start ≤ 2.5 s (p50), ≤ 3.5 s (p90); warm start ≤ 1 s                 | `adb shell am start -W` and an in-app mark |
| 60 fps, no frame over 50 ms (tabs, sheets)                                | Android GPU profiler                       |
| Search submit to results ≤ 1.5 s p95 on 4G                                | an in-app timing mark, against staging     |
| Pin picker ready ≤ 1.5 s                                                  | an in-app mark                             |
| Chat between two devices ≤ 2 s p95; live car ≤ 3 s p95                    | two devices; log times without coordinates |
| Memory ≤ 300 MB on a 30-minute trip day, no upward trend                  | `adb shell dumpsys meminfo`                |
| Live sharing ≤ 8 % battery in 60 minutes                                  | a manual run                               |
| A push arrives within 10 s p95 over 50 sends, no duplicate (01 AC-ARCH-7) | staging and the phone                      |

The app has no in-app timing mark yet (its sources were searched on 27 Dec), so the rows that name one need that code
before a phone session can measure them.

## Not measured: needs a build

Android download ≤ 35 MB (05 §16): `bundletool get-size total` on a release AAB, which no record holds yet.
