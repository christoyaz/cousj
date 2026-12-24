# B57 — publish takes the car (X1, flag off)

## CHANGELOG

### Added

- A ride can be published with one of your cars, and its page shows the car (B57, behind `features.vehicles`,
  off).

## AI-USAGE

| Date            | Step | What                                                                              |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B57  | Cloud thread (Claude Sonnet): publish_trip takes the caller's car, its pgTAP too. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                             | Recorded in full                                     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Thu 24 Dec 2026 | B57 | Decided by Claude: a series' trips take the series' car by a before-insert trigger, so the series job is not rewritten; an archived, unknown or another member's car is one refusal (`not_found`). Changing a ride's car comes later.                                                                                                                                                | review-log X1-7                                      |
| Thu 24 Dec 2026 | B57 | Decided by Claude: M19 never holds Next for the car list, so on a slow or failed read a ride goes without a car; M20 names the car the draft sends. A retry of a publish sent without a car stays without it, though M19 then shows the car.                                                                                                                                         | review-log X1-7                                      |
| Thu 24 Dec 2026 | B57 | Decided by Claude: the trip page reads the car with its own call and shows nothing when the read fails; the review (M20), the person card (M35) and the trip-day peek (M36) show it too.                                                                                                                                                                                             | review-log X1-11                                     |
| Thu 24 Dec 2026 | B57 | Decided by Claude: a deleted member's cars are removed by a before-delete trigger on profiles, else a driver with a past ride in their car could not be deleted; the trip's car answer carries its category, so a category car is named in the app's words.                                                                                                                          | 03 §4 (Cars), `20261225070000_b57_deletion_cars.sql` |
| Thu 24 Dec 2026 | B57 | Decided by Claude: a car that a coming ride or a series not ended uses keeps its model and plate (`vehicle_in_use`); its year and colour may change, since riders are not shown the year and a repainted car is still the same car. The hold lasts an hour past arrival, as long as riders read the plate. A card under a name shows the trip's car only when that member drives it. | 03 §4 (Cars)                                         |
