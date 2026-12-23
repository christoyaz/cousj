# b38b-eta-live-shell

B38b: the `eta-live` Edge Function's HTTP shell (04 §5.6), over the pure plan already landed. The app half (the observed
pace, `eta.stops`, the pickup range and "Running late") follows.

## CHANGELOG

### Added

- B38b: the `eta-live` Edge Function: the driver of an active live session sends the position and the stops the device
  still counts, and gets the drive time of each leg back.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the `eta-live` shell, its tests, config. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Source  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Wed 23 Dec 2026 | B38b | Decided by Claude (technical): `eta-live` answers `route_unavailable` (503) when OSRM is down or finds no route, the code 04 already names, rather than a new one; a second call for one session within 5 s of one that passed the driver and session check is `rate_limited` (best effort, per runtime instance: it keeps a runaway device off OSRM, it is no quota). No service key, nothing stored. There is no `errors.route_unavailable` string yet: the i18n check refuses a key no screen shows, and the device falls back without a message. | 04 §5.6 |

## steps-status

```yaml
steps:
  B38b:
    status: in-progress
    notes: 'the eta-live Edge Function is built (legs from the position through the pending stops, driver of an active session only); open: OSRM_URL and the route server on the host (B15), without which every routed call on staging is route_unavailable; the observed pace and eta.stops in the live task, the pickup range and the status line on M23, M11, M26 and M36'
```
