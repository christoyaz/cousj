# b36-my-trips-refresh

My trips keeps what it shows: a failed refresh, a return to the app and an empty Upcoming.

## CHANGELOG

### Fixed

- B36: My trips keeps the loaded trips when a refresh fails, reads again when the app comes back to the
  foreground, and says when Upcoming is empty, with Find a ride and Offer a ride. Offline it shows the offline strip
  alone, and reads again when the app is back online.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): fixed four My trips (M12) faults, tests first, from two deep checks. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude: an empty Upcoming on M12 draws 07 §5.11's line with Find a ride and Offer a ride under the filter chips, above Past, under any chip; the chips stay. With no trip at all under All, the full empty screen is unchanged. | This note        |
