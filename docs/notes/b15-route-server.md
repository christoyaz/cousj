# b15-route-server

The routing engine in both compose files and the tool that builds its graph (B15).

## CHANGELOG

### Added

- B15: an OSRM service (off until its graph exists) in the dev and host compose files, `pnpm osrm:build` for the
  Lebanon graph and `pnpm dev:routing`; the functions read `OSRM_URL`.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the OSRM service, the graph build tool, ADR 0024, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                              | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B15 | Decided by Claude (technical): OSRM runs from the `-debian` tag by digest, its graph is built off the host, and its profile stays off until the graph is on the host. | ADR 0024         |

## steps-status

```yaml
steps:
  B15:
    status: in-progress
```
