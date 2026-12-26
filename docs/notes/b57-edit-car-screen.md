# b57-edit-car-screen

Extra X1 before its flag: the driver changes a published ride's car on Edit trip.

## CHANGELOG

### Changed

- B57: Edit trip offers the driver's cars (behind `features.vehicles`, off), for one day or every week; a
  passenger's trip page reads the car again after an edit.

## AI-USAGE

| Date            | Step | What was done                                                    |
| --------------- | ---- | ---------------------------------------------------------------- |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the car on Edit trip, tests first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                          | Affects       |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Sat 26 Dec 2026 | B57-14 | Edit trip shows the car as radio rows under the note (at most three cars), with no "no car" choice; the database still allows it. | Design 05 M30 |
