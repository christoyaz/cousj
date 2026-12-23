# b30-m23-three-height-sheet

M23 (Search results) gets the three-height sheet that 05 §4.9 gives it (S0-32, S0-66, S0-94), over the map it already had. Part 2 of 2 of the drift the Maestro thread found (M26 is b31-m26-three-height-sheet).

Notes as built:

- `SearchResultsScreen` is now an `AppBottomSheet` (`results.sheet`; handle `results.sheet-handle`, "Show more"). Peek: the heading ("3 drivers going to CST Mar Roukoz") and the best match's row, M28's way (`results.list` is that peek block, `results.row.0` the row). The rows after it are the half and full content, a virtualised list keyed by the trip id (`results.more`, rows `results.row.1…`; 05 §16). Post my request stays the `ActionBar` (`results.action`) pinned under the sheet, drawn when the route gives it (still not, until M24). The loading rows, the error with Try again and Get help, and the empty line are the peek's content, as 05 S-EMPTY says. Every testID and label the screen had is kept.
- `ui/AppBottomSheet` gains `scrolls={false}` and `SheetFlatList`: the sheet adds no scroll view, and the screen brings a FlatList padded under the bar (05 §16 requires lists to be FlatLists, which the sheet's scroll view could not give). The five other users of the sheet (PinPicker, TripDetailSheet, FindPassengers, TripDay, PassengerDay) are unchanged: `scrolls` defaults to true.
- The route (`ResultsRoute`) gives the map the sheet's height, so the markers stay in the open part.
- Peek holds the best match's whole card, not only its driver row as 05 §4.9 words it: the card's `TripCard` has no driver-row-only form yet, and M28 already peeks with the whole row. A driver-row peek waits for that split of `TripCard`.
- Decided by Claude: with several results the sheet opens at half, with one or none at peek. 05 §4.9 names the heights but not the one a screen opens at (S-EMPTY says "stays at peek"); half shows the ranked list on arrival, which Maestro find-01 reads. A screen reader opening at full is not built for any sheet yet.
- Not built (as before): the "Might be tight for the driver's promise" chip, X7's alert, X3's price. Not checked on a device.

## CHANGELOG

### Changed

- B30: the search results (M23) are the three-height sheet over the map: the best match at peek, the ranked list at half and full, Post my request pinned below.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B30  | Cloud thread (Claude Sonnet): rebuilt M23's sheet as the three-height sheet, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                               | Recorded in full                           |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Tue 22 Dec 2026 | B30 | Decided by Claude: M23's sheet opens at half with several results, at peek with one or none; the peek holds the best match's whole card until `TripCard` has a driver-row-only form. `AppBottomSheet` gets a FlatList slot for 05 §16. | `docs/notes/b30-m23-three-height-sheet.md` |
