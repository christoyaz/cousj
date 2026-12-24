# b15-osrm-memory

B15: the routing server is capped at 512 MiB (it was 1.5 GiB), and the graph build loads it before anyone sends the graph. The first build (run 51545480733, 24 Dec) gave a graph of 286 MiB on disk and 201 MiB of server memory after the checks. The staging host has about 5.4 GB free at rest, of which about 3 GB can go for some seconds every 10 minutes, and no swap: at that moment a full 512 MiB still leaves about 1.9 GB.

Notes as built:

- `tools/osrm/check.ts` runs the server under the same cap as the compose file (a test holds them equal), then asks 400 requests, 8 at a time: routes of two or three points and every third a table of 61 points (the search refine's largest). It prints the route and table p95 and the server's highest memory, and fails if a request fails (a server killed at its cap fails them). The p95 values are printed, not gated.
- At the cap the server is killed and restarts: publishing gets an estimated route, search keeps its estimates, live arrival times are unavailable until it is back.

## CHANGELOG

### Fixed

- The routing server may take at most 512 MiB of the host's memory.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the 512 MiB cap and a load test in the graph build check. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                           | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B15 | Decided by Claude (technical, from the first build's numbers): the routing server's cap goes from 1.5 GiB to 512 MiB, about 2.5 times what it used; the whole-Lebanon graph stays. | 04 §3.1          |
