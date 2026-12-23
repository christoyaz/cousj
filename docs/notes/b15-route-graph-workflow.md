# b15-route-graph-workflow

The routing graph is built, checked and sent by GitHub Actions (B15, route server part 2b).

## CHANGELOG

### Added

- B15: the workflow `route-data` builds the routing graph each month, asks it the golden routes, reports its size and
  sends it to staging while `ROUTE_DATA_SEND` is `on`.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the `route-data` workflow and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B15 | Decided by Claude (technical): the graph is sent only while the repository variable `ROUTE_DATA_SEND` is `on`, so its size can be read before anything reaches the host. Dora's golden route, whose start was not recorded, is 8 to 11 km.               | 01 §9.1          |
| Wed 23 Dec 2026 | B15 | Decided by Claude (technical): a staging deploy that finds the host's lock held (a graph or map upload) tries again, up to ten times a minute apart, instead of failing; the upload stays out of the deploy queue, where it could drop a waiting deploy. | 01 §9.1          |
