# b37-stop-weekly-seat

A passenger stops a weekly seat from the trip page (B37; 05 M31, S0-111).

## CHANGELOG

### Added

- B37: "Cancel my seat" on a weekly seat asks "Only Mon 12 Oct" (this day) or "Stop my weekly seat".

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B37  | Cloud thread (Claude Sonnet): the weekly stop in the passenger's sheet. |

## decisions-log

| Date            | Id       | Decision                                                                                                                                                                       | Recorded in full |
| --------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B37-STOP | The choice shows only when the weekly cancel terms answer for the seat. Stopping also cancels this day, so a line under the choice says so and that weeks already booked stay. | design 05 M31    |
