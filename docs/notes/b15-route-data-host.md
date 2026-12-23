# b15-route-data-host

The routing graph reaches the staging host (B15, route server part 2a).

## CHANGELOG

### Added

- B15: `deploy.sh mapdata graph` installs a routing graph sent over the deploy key, starts routing on it and checks a
  route; with no graph on the host, routing stays off.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B15  | Cloud thread (Claude Sonnet): `mapdata graph`, the profile switch and tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B15 | Decided by Claude (technical): the request is `mapdata graph`, and the routing profile and `OSRM_URL` come from the graph being on the host, so no one edits the host's environment file to turn it on.       | 01 §9.1          |
| Wed 23 Dec 2026 | B15 | Decided by Claude (security): the graph install saves `route.osrm_dataset_version` with a `settings.update` audit row (actor system); the row holds the date in ISO form, since eight digits read as a phone. | 08 §13.4         |
