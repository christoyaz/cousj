# b38-home-open-trip-day

DS-07, part 1: Home's next-ride card offers Open trip day from T−60 (05 M11, S0-86; B38).

Notes as built:

- `opensTripDay(next, now)` (`features/home/trip-day-entry.ts`) decides the button: from 60 minutes before the departure (no upper bound while live), for a seat that is `confirmed` or `boarded` and a trip that is `scheduled`, `boarding`, `in_progress` or `arrived`. A cancelled, finished or lapsed seat or trip, and a departure that cannot be read, draw none. The server still enforces Start trip at T−15 (03 §4.7).
- The button is an `AppButton` `secondary` (tonal, 48 dp). Design 05 says `primaryContainer`; in the tokens `primaryContainer` and `secondaryContainer` are both #DFE0FF, so nothing differs on screen. It sits under the card inside the booked seat's outlined box, and beside the driver's card (a sibling, never a button inside the card's button). It opens M36 (`/trip/[tripId]/day`); the box and card still open M26.
- The gate runs on `useClockSince(readAt)` (the read's time moved on by the time since the read, ticked every 30 s), not on `readAt` alone: Home reads once per focus, so a card opened at T−61 would never have shown the button (found by the Opus critique; red test "opens by itself when T−60 passes"). "Today/Tomorrow" still uses the read's clock.
- Not in this part: the status line ("Ride hasn't started yet", then "On the way · live"). It needs `driver_started_at` in `get_home` (a migration) or a second read on Home, so it is the next part of DS-07 step 1; until then the card shows no status line rather than a stale one.
- Still missing for DS-07 after this part (17 Dec walk, gaps 1 to 3 and 5): the driver's live position task wired to Start trip, the passenger's live car on the map, boarding by code (Karim types the code, Maya's trip day shows it), the wrap-up sheet M40, and the demo seed's live-location flag for Karim.

## CHANGELOG

### Added

- B38: Home's next ride shows Open trip day from 60 minutes before the departure, for the booked passenger and for the driver; it opens the trip day.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Mon 21 Dec 2026 | B38  | Cloud thread (Claude Sonnet): DS-07 part 1, Open trip day on Home's next-ride card (T−60 rule). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                         | Recorded in full                       |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Mon 21 Dec 2026 | B38 | Decided by Claude: Home's Open trip day ships before the status line; a line that could be stale after Start trip is worse than none, so the line waits for `driver_started_at`. | `docs/notes/b38-home-open-trip-day.md` |
