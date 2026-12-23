# b38-absent-sheet

The driver's Absent button asks first (M39, DS-07, DS-10).

Notes as built:

- `TripDayScreen` now wraps `TripDayView`: Absent opens `AbsentSheet` (a ConfirmSheet) with the title "Mark {{name}} as absent?" and the line "{{name}} can contest within 24 h." (05 M39, S0-115, full name). Only Mark absent (red) sends `mark_absent`; Cancel, the scrim and back send nothing. The sheet closes at the tap; a refusal still shows in the peek's notice strip (`useTripDayActions` is unchanged). While the sheet is up the day behind it is hidden from the screen reader.
- With no rider name from the server the sheet says "this passenger" (`tripday.absent.sheet.*.anon`).
- Not built: the passenger's "Report that … didn't come?" sheet (M39's other half) and the X6 line ("100 % of the seat share goes to you"). The 24 h in the line is the design's text, not read from a setting. Not checked on a device.

## CHANGELOG

### Added

- B38: marking a passenger absent now asks "Mark {{name}} as absent?" first, with the 24-hour contest line.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the driver's "Mark … as absent?" sheet with its tests. |
