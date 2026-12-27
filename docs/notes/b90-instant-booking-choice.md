# b90-instant-booking-choice

B90 part 1: the driver's instant booking choice, stored. Off behind `features.instant_booking`; nothing books by it
yet.

## CHANGELOG

### Added

- Switched off: a driver can mark a trip or a weekly trip for instant booking.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B90  | Cloud thread (Claude Sonnet): instant booking columns, publish, set_instant_booking, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sun 27 Dec 2026 | B90 | Decided by Claude: the driver changes instant booking with its own call, `set_instant_booking`, not as a key of the trip edit. It changes no seat already held, so it tells nobody and moves no edit number. | design 03 §4.2   |
