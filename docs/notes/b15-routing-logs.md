# b15-routing-logs

The router's log holds no coordinate (PT-LOG-01, as far as it can be proven away from the host).

## CHANGELOG

### Security

- B15: the routing engine logs errors only, since its warnings name a failed request with its coordinates, and the
  graph build fails if the real server's log holds one after its checks and load.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B15  | Read osrm-routed v26.9.0's logging; test first: the level, no published port, and the log search in the build. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B15 | Decided by Claude (technical): `osrm-routed` runs at `ERROR`, not the design's `WARNING`: v26.9.0 writes a failed request's target, coordinates included, at warning level. The server's warnings are lost; the health check and the functions' own logs remain. | 04 §3, ADR 0024  |
