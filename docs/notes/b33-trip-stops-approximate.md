# b33-trip-stops-approximate

The trip page (M26) of a viewer without a seat shows the route as a stop list: the other riders only as "Near {locality} (approximate)" (05 P3, S0-95; DS-11, DS-03).

Notes as built:

- Checked first, on the SQL: `get_trip` for a pending requester and `search_trips` (for a prospect) give the other riders' stops through `private.stop_view` in the mode `visibility.stops_before_acceptance` names (seeded `"area"`): a centre, a radius, a count and a locality, never a label, name, time, seq or id (migration `20261128190000_b30_stop_view.sql`; `get_trip` in `20261222080000_b38_seat_code_state.sql`). The two ends are the driver's own, exact by design (08 V-9). No privacy fault found.
- `features/trip/prospect-stops.ts` builds the rows from the parsed `RequesterTrip` or `SearchTrip`: the departure with its time, one numbered row per area or point (a `snapped` or `exact` setting is drawn as an area too, from the locality only; no coordinate, centre or count reaches a row; no locality reads "Near the route (approximate)"), the campus row and the promise line to a campus. From a campus the list ends with the last area. `ui/StopList` takes rows without a time: none is drawn or read ("Stop 2, near Dekwaneh (approximate)").
- `TripDetailSheet` draws the list under the trip card in its own band (at most 30 % of the screen height, then it scrolls). `PassengerTrip` gives it to a requester and a prospect; a booked passenger gets none yet (the riders' short names, "Also in the car", are not built).
- Not checked on a device; the list's look at the half and full sheet heights belongs to the three-height sheet (B27), not built here.

## CHANGELOG

### Added

- B33: the trip page shows the route as text for a viewer without a seat, other riders only as "Near … (approximate)".

## AI-USAGE

| Date            | Step | What was done                                                                                                      |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B33  | Cloud thread (Claude Sonnet): checked what the server sends a viewer without a seat; built the stop list for them. |
