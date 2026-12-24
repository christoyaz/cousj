# b38b-passenger-notice

## CHANGELOG

### Added

- B38b: while the driver's position shows on the trip day, the passenger reads "The driver's position is shown to you only for this trip. Don't record or share it." (08 L-10).

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38b | Cloud thread (Claude Sonnet): the passenger notice of 08 L-10; the failing test came from a live-location review. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                         | Recorded in full                                             |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Thu 24 Dec 2026 | B38b | Decided by Claude: the passenger notice (08 L-10, key `live.passenger_notice`) shows every time the driver's position is on the map, not only the first time (08 §20.8 still says "first time"). | apps/mobile/src/features/trip/screens/PassengerDayScreen.tsx |
