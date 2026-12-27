# The speed targets: what is measured, and what is not

One row for each speed target the design names (05 §16, 04 §2.8, 01 §12 and AC-ARCH-7, 09). Status on Sun 27 Dec 2026. A local figure shows that the code is not slow by itself; it does **not** meet a target set for a phone,
for staging or under load, and no row is marked met on the strength of one.

## Measured

| Target                                                             | Figure                                                                         | Where it comes from                                                         | Verdict                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------- |
| `search_trips` p95 ≤ 50 ms at 2,000 scheduled trips (04 §2.8)      | p95 4.8 to 26 ms                                                               | [matching.md](matching.md), local                                           | met locally, not by the design's own data set |
| App JavaScript ≤ 6 MB (05 §16)                                     | 7,479,338 B (24 Dec)                                                           | [baseline.md](baseline.md), checked in CI                                   | **over budget**                               |
| Database calls p95 < 500 ms (09, under load)                       | p95 5 to 13 ms (six reads), 17 to 21 ms (`send_message`), one caller at a time | [three local runs](../../evidence/perf/2026-12-27/speed-runs.txt)           | local only; under load not shown              |
| Chat: send, the other side shows it, ≤ 2 s p95 (05 §16)            | p95 25 to 29 ms (send, event, the other side's read), 15 sends a run           | same                                                                        | server part only; the two phones not shown    |
| Realtime join < 1 s (01 §12, under load)                           | p95 12 to 15 ms, 30 joins a run                                                | same                                                                        | local only; 2,000 connections not shown       |
| A database event reaches a subscriber (part of the live car ≤ 3 s) | p50 3.3 ms, p95 4.8 ms, 100 messages                                           | `tools/realtime/user-topic.int.test.ts`, same file                          | server hop only                               |
| `search-trips` end to end p95 ≤ 800 ms, warm (04 §2.8)             | staging, searches that found nothing: median 590 to 1,446 ms, max 1,620 ms     | [the staging run](../../evidence/load/2026-12-26-staging-stepped-search.md) | **not shown** for a search that finds trips   |

The local runs: a Linux cloud machine with 4 CPU cores, the demo data (fictitious), no network between caller and
server. The read and send calls are timed at the client, through the gateway, with the sign-in token checked.

## Not measured: needs staging

| Target                                                                            | What it takes                                                                 |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `search-trips` p95 ≤ 800 ms with matches, 20 searches/s (04 §2.8)                 | reset demo data, then a load run with the host watched (the PC manager's yes) |
| Driver-side pins with refinement p95 ≤ 800 ms (04 §2.8)                           | routing on, then the same kind of run                                         |
| OSRM `/table` p95 ≤ 100 ms, route p95 < 500 ms, memory < 1.5 GB (04 §2.8, §3)     | the route server with its graph; a cloud session cannot build the graph       |
| 100 requests/s with 2,000 Realtime connections, publish p95 < 500 ms, no 5xx (01) | a larger run than the student has allowed so far (ADR 0032)                   |

## Not measured: needs a phone

| Target (05 §16 unless said)                                 | How it is measured                                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Cold start ≤ 2.5 s (p50), ≤ 3.5 s (p90); warm start ≤ 1 s   | `adb shell am start -W` and the in-app mark                                                         |
| 60 fps, no frame over 50 ms (tabs, sheets)                  | Android GPU profiler                                                                                |
| Search submit to results ≤ 1.5 s p95 on 4G                  | in-app timing mark, against staging                                                                 |
| Pin picker ready ≤ 1.5 s                                    | in-app mark                                                                                         |
| Chat between two devices ≤ 2 s p95; live car ≤ 3 s p95      | two devices; log times without coordinates                                                          |
| Memory ≤ 300 MB on a 30-minute trip day                     | `adb shell dumpsys meminfo`                                                                         |
| Live sharing ≤ 8 % battery in 60 minutes                    | a manual run                                                                                        |
| A push arrives within 10 s p95 over 50 sends (01 AC-ARCH-7) | staging and the phone                                                                               |
| Android download ≤ 35 MB                                    | `bundletool get-size total` on a release AAB (no phone needed; a release AAB has to be built first) |

The app has no in-app timing mark yet (its sources were searched on 27 Dec), so the rows that name one need that code
before a phone session can measure them.
