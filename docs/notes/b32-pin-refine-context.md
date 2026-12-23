# b32-pin-refine-context

B32 part 5a, the database side of the driver's pin refine (04 §2.3 and §2.6, the second batch form of `refine`: one trip, up to ten pins). Nothing calls it yet: part 5b is trip-quote's mode, then the app's M28 reads it.

Notes as built:

- `public.begin_pin_refine(p_trip_id, p_passenger_request_ids)`: the driver's own call with the member's token. An active member; the trip exists and the caller drives it (else `not_found`, `field: trip_id`, as an unknown trip); scheduled (`invalid_state`); one to ten distinct ids (`invalid_input`, `passenger_request_ids`: `one_to_ten`, `uuid` for a null, `distinct`); then the `trip_quote` limit that the other quotes count (`limits.quotes_per_min`). Answers `{requested_by, trip_id}` and nothing of a pin.
- `svc.refine_pins_context(p_caller, p_trip_id, p_passenger_request_ids)`: service role only. The campus, settings, holidays, the trip with its live stops (the driver's own, so exact; no stored leg, route total, planned time or promise) and the pins: only those `search_passenger_requests` would list for that trip (its filters are repeated here, since this read comes in a later transaction: open and unexpired, the trip's campus, direction and day, the time fit, the corridor, not the caller's own, the passenger active and accepting invites and outside a block either way, no pending or accepted link and no live seat), in the order asked, each as `{passenger_request_id, point}`. Any other id is left out in silence. A test keeps the two filters equal over each state change of the pin search tests (blocks, suspension, time fit, direction, day, corridor, closed, expired, campus, a link, a live seat, the own pin), so they cannot drift apart unnoticed.
- **The security point (student decision 17 Dec 2026, B32 part 2 and part 4B rows of the decisions log).** A driver sees a pin as an area (S0-96, 08 V-9), and `refine` computes numbers from the pin (the detour, the new campus time). From the true point, a driver with several trips on different lines could compare them and narrow the pin below its area. The point returned here is the centre of the pin's V-9 area (`private.point_area`, a function of the cell only), so any number computed from it is the same for every true point of the cell, however many trips or pins the driver asks about. pgTAP proves it by moving R2 inside its cell four ways (the whole context is equal), and that two pins in different cells still differ. The next part adds a Deno test of the same property across several trips. Cost: the ranking of pins is slightly less exact than with true points.
- The existing `invite` quote (03 §4.3, B32 part 4) still measures the exact pin and narrows only its answer (bucketed detour, 4-minute window): the residual the decisions log leaves open for a driver with several trips remains there, and flows to the student as before; this part does not touch it.
- No new column (the data inventory is unchanged). Version 20261222970000 is claimed in the ledger.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B32  | Cloud thread (Claude Sonnet): the database side of the driver's pin refine, on area centres. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B32 | Decided by Claude (security; student decision 17 Dec 2026): the pin refine measures every pin from the centre of its V-9 area, so a driver with several trips cannot narrow a pin below its area; the ranking is slightly less exact than with true points. The `invite` quote's residual stays as logged. | 04 §2.6; 08 V-9  |
