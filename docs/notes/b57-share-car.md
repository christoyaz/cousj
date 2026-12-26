# b57-share-car

Extra X1 before its flag: the emergency share text names the trip's car.

## CHANGELOG

### Changed

- B57/B79: the trip details shared from the emergency screen name the car and its plate (behind
  `features.vehicles`, off).

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the car in the share card and its text, tests first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                     | Affects        |
| --------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Sat 26 Dec 2026 | B57-15 | The share card takes the car from `get_trip_vehicle`, so who sees it and the plate is one rule; a car it refuses is left out and the card stays.                                             | Design 03 §4.7 |
| Sat 26 Dec 2026 | B57-16 | The emergency feature reads `vehicles/car` and `vehicles/keys` directly, not the index (an exception to design 05's rule): the index loops back to the emergency screen and loads half made. | App            |
