# b36-pin-edit-app

B36, part 3 of the pin edit: Edit trip (M30) lets the driver move the trip's point on the map (M17).

## CHANGELOG

### Added

- B36: Edit trip's Start (to a campus) or End (from a campus) row opens the map; the new point is quoted by the server
  and saved with the trip, for this day alone on a weekly trip.

## AI-USAGE

| Date            | Step | What was done                                                         |
| --------------- | ---- | --------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B36  | Cloud thread (Claude Sonnet): Edit trip moves the trip's point (M17). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                            | Recorded in full                               |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Sun 27 Dec 2026 | B36 | Decided by Claude: a point moved on Edit trip is for this day alone on a weekly trip (the series has no point); the page shows the row and says so. | `docs/design/05-mobile-app.md` M30 (as built). |
