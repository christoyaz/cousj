# b38-passenger-live-from-start-tap

The passenger's trip day (M36) says "On the way · live" only after the driver's own Start trip tap (`driverStartedAt`), not when the trip's state is `in_progress`. The clock moves a trip to `in_progress` at the departure with no tap (03 TR-3, T-START-1), so a passenger used to see "On the way · live" and the live-car watcher started for a ride the driver had not started; Home's card (`rideStatusLine`) already read the tap.

Notes as built:

- `passengerDay().status` is `live` when `driverStartedAt` is set and the trip is `in_progress`; a clock-started trip with no tap stays `pending` from T−60. `PassengerDayTrip` gained `driverStartedAt` (the passenger page already carries it). The live-car watcher in `TripDayRoute` follows the same status, so it starts only after the tap. The buttons that open from the trip's state (I'm on board, I've arrived, Driver didn't come) are unchanged.
- Proofs: `trip-day-passenger.test.ts` (live only with the tap; pending for a clock-started trip; over wins) and `PassengerDayRoute.test.tsx` (the screen says "Ride hasn't started yet" for an in_progress trip with no tap). Nothing seen on a device.

## CHANGELOG

### Fixed

- B38: the passenger's trip day shows "On the way · live" only once the driver has tapped Start trip, not when the clock starts the trip.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the passenger's ride status "live" now follows the Start trip tap. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                      | Recorded in full                                      |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude (technical): the passenger's "live" status reads `driver_started_at`, as 05 §4.3 and Home's card do, not the trip's `in_progress` state (S0-58, T-START-1). | `apps/mobile/src/features/trip/trip-day-passenger.ts` |
