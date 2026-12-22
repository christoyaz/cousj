# b38-pickup-code-screens

DS-07, boarding by code: Maya's trip day shows her four-digit pickup code, Karim's trip day takes it (03 BK-5; B38).

Notes as built:

- No migration and no `packages/` change: `getPickupCode` and `submitPickupCode` were on main with their parsers; this part is their first caller (`usePickupCode`, `useTripDayActions.code`).
- The design keeps « I'm on board »: BK-5 and the decisions log of Wed 16 Dec 2026 say the passenger's tap stays optional, and a seat marked on board may still be boarded by code. Only the code earns the "✓ Verified" mark. So Maya's screen shows the code beside the tap, and the tap is unchanged. 05 M36 gains one dated amendment line in each of "Driver actions" and "Passenger actions" (it was silent on the code).
- Passenger: `passengerDay().code` (a confirmed or boarded seat on a trip not yet over) turns the read on; `usePickupCode` reads again with every read of the trip page (the route passes the page) and when the seat's status changes, so a seat the driver boarded by code reads `used` and the digits leave the screen, and a code the fifth wrong try locked shows as locked at the next read of the trip (a wrong code sends no broadcast; only a match does, so the locked line seldom shows before the driver picks Maya up without the code, after which a locked code shows nothing). Maya's own « I'm on board » tap does not use the code, so the digits stay then (server: `used` needs `pickup_code_at`). A failed read is tried again twice, 4 s apart (again for each read of the trip), and keeps what the seat showed before while its status is the same; with nothing shown it shows nothing (the tap still works). A locked code on a seat already `boarded` shows nothing. The digits live in the hook's state only. `PickupCodeCard` sits in the peek under the ride status line.
- Driver: `driverDay().next.code` is true from the same server instant as « I'm here » (`hereOpensAt`) while the seat waits and the trip is boarding or started. `CodeEntry` (peek, under the two buttons; keyed by booking and misses, so the next passenger's field is empty): a digits-only field with the number keyboard (`AppTextField` gained `keyboardType`) and « Board by code » at four digits. One event id per tap (`code:<booking>:<digits>` is the write key, so an immediate retry of the same digits after a failure returns the first answer; `useWrite` keeps one key slot, so another tap in between, such as « I'm here », replaces it and the same digits then cost a new try; the next guess is a new tap and a new try). A wrong code is an answer, not an error: "That code doesn't match. N tries left.", and `codeMisses` remounts the field so it comes back empty. After the fifth wrong code (answer `tries_left` 0, or `invalid_state` with `detail.state` `locked` from a closed code) the field is replaced by « Picked up without code » (`mark_boarded`), per the Wed 16 Dec decision ("then Absent or Picked up without code"). The locked state is kept for this session only; after a restart the driver's next try learns it from the server.
- Owed, not here (found by the Opus critique):
  - **A seat Maya marked on board leaves Karim's peek, so he can no longer type her code** (and it can never earn the mark). BK-5 and `submit_pickup_code` still accept a code for a `boarded` seat unless the driver boarded it without code. The driver's seat read has no flag that tells "tapped by the passenger" from "boarded by code" or "without code", so the fix is a server read field (migration, critical) plus a peek that keeps such a seat. Until then the demo has Maya not tap « I'm on board » first. The coordinator should decide this.
  - The keyboard may cover the code field: the field is Paper's `TextInput` inside `AppBottomSheet`, not `BottomSheetTextInput`, and the screen has no keyboard avoiding. Needs the next phone session (05 §14, 2.4.11).
  - The driver's seat read carries no code state, so a restarted app shows the field until the first try.
  - Maya's trip day still shows "On the way · live" when the clock (not Karim's tap) started the trip: `trip-day-passenger.ts` decides `live` from `trip.status`, while `PassengerTrip.driverStartedAt` is parsed and unused. A fix in `passengerDay` plus its tests; it touches the screen the live-car thread is changing, so it waits for that PR.
  - Still missing for DS-07: the live car on Maya's map, the M40 wrap-up, the geofence arrival, the Maestro flow, and `features.live_location` is off in the demo seed.

## CHANGELOG

### Added

- B38: a passenger's trip day shows their four-digit pickup code, and the driver types it at the pickup to board them (« Board by code »; « Picked up without code » after five wrong tries).

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): DS-07 boarding by code, Maya's code and Karim's field. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                       | Recorded in full                        |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude: « I'm on board » stays beside the pickup code (03 BK-5 and the Wed 16 Dec decision keep it); « Picked up without code » shows only after the code is locked, so the code is the first way to board and the mark stays rare. | `docs/notes/b38-pickup-code-screens.md` |
