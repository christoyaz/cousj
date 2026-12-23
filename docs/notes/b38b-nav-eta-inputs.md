# b38b-nav-eta-inputs

B38b: the driver's phone gets what it needs to turn `eta-live`'s leg times into arrival times (04 §5.6).

## CHANGELOG

### Added

- B38b: `eta-live` also answers each leg's stop kind, the traffic factor of the hour and the pickup dwell.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the navigation read's factor and dwell, `eta-live`'s. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                             | Source  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| Wed 23 Dec 2026 | B38b | Decided by Claude (technical): `eta.tod_factors` is a staff setting the phone cannot read, so the driver-only `get_navigation_stops` answers `tod_factor` (the hour's) and `dwell_s` (`trip.pickup_dwell_s`), and `eta-live` passes them on with each leg's `kinds`. No new setting is made public and no new table or RPC is added. | 04 §5.6 |
