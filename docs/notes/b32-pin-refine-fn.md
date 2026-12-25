# b32-pin-refine-fn

B32 part 5b, the second form of trip-quote's `refine` mode (04 §2.6): one trip of the driver's and up to ten passenger pins named by id. Of the pin refine: 5a `begin_pin_refine` and `svc.refine_pins_context` (database, on main), 5b this (function). The api-client call and the M28 wiring are on main too. It adds a form to B30 part 1b-ii's mode.

Notes as built:

- `POST {mode: "refine", trip_id, passenger_request_ids}` with the member's token, exactly those three keys, one to ten distinct ids, else `invalid_input` before any call. A body that holds `trip_id` is this form, one that does not is the search's form (`refine-parse.ts`).
- The handler calls `begin_pin_refine` with the member's token (the driver, the trip, the limit; it names the caller and the trip, which must be the asked trip), then `svc.refine_pins_context` with the service key, then one OSRM `/table` over the pins and the trip's stops (`refinePins` in `refine.ts`, which reuses the search's best-insertion with the pin's own row of the matrix). The body and both calls carry ids only: the function never holds a pin's coordinate, and each pin arrives from the database as the centre of its V-9 area, so a driver with several trips cannot narrow a pin below its area (student decision 17 Dec 2026; Deno test with three trips and several true points of one cell).
- The answer per pin: `detour_s` in whole `match.detour_bucket_s`, `detour_min_display`, `campus_eta_at` (to a campus only, rounded up to the whole minute; null from a campus) and `breaks_promise`, in the order asked. A pin over `match.max_detour_s`, with no route or that the time model cannot chain is left out; OSRM down, slow (4 s) or answering a wrong shape is `estimates_only` with no result; no trip and no pin is `refined` with no result and no OSRM call. A context that does not fit the ask (an unasked or repeated pin, a bad point, more than one trip, another trip) is a 500, as in the search's form.
- What the driver can still tell, said once: the numbers depend on the area centre and the driver's own stops only, but whether a pin is listed for a trip still follows the corridor test at the pin's true point (as in `search_passenger_requests`; the same class as the invite quote), and this form is held to the shared `trip_quote` limit of 30 a minute, not the search's pin limits. If OSRM answers `NoSegment` for one pin, the whole call is `estimates_only` (only a null cell leaves a single pin out). The answer follows the order asked, whatever order the read gives.
- Residual, said once: the ranking is slightly less exact than with true points; the modelled campus time per pin is a function of the area centre and the driver's own stops only.
- The app's M28 already calls this form (`getPinRefine` through `usePassengerPins`, on main before this part): until now the call was refused and the rows stayed as searched. Once deployed, with routing on, the first ten rows are re-ranked and a pin the answer leaves out disappears unless invited (05). With routing off the answer is `estimates_only` and the rows do not change.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B32  | Cloud thread (Claude Sonnet): the second form of trip-quote's refine mode for a driver's pins. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B32 | Decided by Claude (technical): the driver's pin refine is a second form of `refine`, told apart by `trip_id`; the member answer is the whole-bucket detour, the minutes, the campus time to the whole minute and the flag, in the order asked; the function never holds a pin's point. | 04 §2.6          |
