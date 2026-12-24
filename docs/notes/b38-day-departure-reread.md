# b38-day-departure-reread

B38, the open trip day around the departure (DS-07 phone run of 24 Dec: « Arrived » stayed inactive on the Android emulator for over 3 minutes after the departure).

Notes as built:

- What makes « Arrived » active (`driverDay`): the trip reads `in_progress` (the driver's Start trip sets it at once, TR-3; otherwise the clock does at the departure) and the phone's own clock has passed `departureAt` (`useNow`, read again every 30 s). New tests pin that a started trip's day left open opens « Arrived » by itself within 30 s after the departure and keeps it open (`TripDayArrivedClock.test.tsx`; they passed before any fix).
- What the screen did not do: when the clock (not the driver's tap) starts a trip, the server says so on the trip topic only. A message that is late or lost left the open day reading `boarding`, with « Start trip » and no « Arrived » at all, until the day was left and opened again. `TripDayRoute` now reads the trip again at each tick of the clock once the departure has passed and the trip still reads not started (`scheduled` or `boarding`), until it reads as started. The read the screen made when it opened does not count twice. The same read happens when the app comes back from the background (`AppState` `active`), since the topic's messages do not arrive while the phone is away, and for the passenger's day, which shares the route. Seen only in component tests (`TripDayDeparture.test.tsx`, red records `lanes/B38-day/red-departure-reread.txt` and `red-foreground-reread.txt`), not on a device.
- Not proven, still possible on the phone run: a phone clock more than the wait behind the server's (« Arrived » is gated on the phone's clock; the app holds no server time offset). Design: 03 §1.5 and RC-24 say device clocks are not trusted for evidence (the server stamps), 05 §M36 says « Arrived » is enabled from the departure time without saying whose clock; nothing is built for a clock that is behind, the coordinator asked only for the reading; a Start trip the server refused, which shows its sentence.

## CHANGELOG

### Fixed

- Trip day (driver and passenger): a day left open past the departure reads the trip again until it reads as started, and again when the app comes back from the background, so « Arrived » appears even when the trip topic's message is lost.

## AI-USAGE

| Date            | Step | What was done                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the open trip day reads the trip again past the departure. |
