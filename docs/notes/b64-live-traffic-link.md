# B64: See live traffic button on the trip day

## CHANGELOG

### Added

- B64: a See live traffic button on the trip day opens Google Maps' traffic layer on the trip's campus. It is behind
  `features.live_traffic`, off as shipped.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B64  | Cloud thread (Claude Sonnet): See live traffic button; critique by Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                   | Recorded in full   |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| Sun 27 Dec 2026 | B64 | Student's PC manager, for the student: live traffic is not drawn in the app (Google and Mapbox terms do not allow it on our map, and no open feed covers Lebanon). The trip day has a button that opens Google Maps' traffic layer on the trip's campus only, behind its own switch, features.live_traffic, off until the student says so. | docs/design/05 M36 |
