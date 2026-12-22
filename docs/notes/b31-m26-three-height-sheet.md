# b31-m26-three-height-sheet

M26 (Trip detail) gets the three-height sheet that 05 §4.9 gives it (S0-32, S0-66, S0-93), over the map it already had. Part 1 of 2 of the drift the Maestro thread found: M23 (search results) follows in its own pull request.

Notes as built:

- `TripDetailSheet` is now an `AppBottomSheet` (`testID` `trip.sheet`; the handle `trip.sheet-handle` is the "Show more" / "Show less" button). Peek: the title, the state strip and the trip card with its driver row. Half and full: the stop list (`trip.stops`, prospects only for now). The viewer's one action stays the `ActionBar` (`trip.action`, `trip.action-primary`), pinned under the sheet at every height. Every testID and label the page used before is unchanged.
- The page (`PassengerTrip`) no longer measures the sheet with a layout event: the sheet tells it the height it rests at (`onSheetHeight`), which goes to the map's padding and attribution, and the snackbar now sits just above the sheet, as M28's does (at the bottom inset when the seat is gone and there is no sheet, e.g. after "Cancel my seat").
- A seat with no action (boarded, completed) has no bar; the sheet keeps a blank strip the height of the bottom inset so the stop list does not end under the gesture area.
- The design's testIDs `trip.sheet.expand` and `trip.sheet.collapse` (05 line 531) are the handle `trip.sheet-handle` here, as on M17 and M28; the one name is named in 05 with a dot and built with a dash by `AppBottomSheet` for all five screens.
- Not built (own parts, as before): the booked passenger's stop list with the riders' short names and the co-riders, the car, the price and the driver's reliability counts in the full height, the "Every Monday" line, Report trip. The half height shows the stop list only where the page gives one; for the other viewers it is empty.
- Not checked on a device.

## CHANGELOG

### Changed

- B31: the trip page (M26) is the three-height sheet over the map, peek, half and full, with the action pinned below it.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B31  | Cloud thread (Claude Sonnet): rebuilt M26's sheet as the three-height sheet, tests first. |
