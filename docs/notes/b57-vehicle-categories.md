# b57-vehicle-categories

Extra X1: the eight car categories behind "My model isn't listed" (`features.vehicles` stays off).

## CHANGELOG

### Added

- B57: the eight car categories of "My model isn't listed", with the design's consumption figures. The demo reset
  keeps the car model table.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the eight category rows, their test, the demo reset's KEEP. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                          | Recorded in full                                     |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Thu 24 Dec 2026 | B57 | Decided by Claude, where 04 §7.6 names the categories and their figures but not how a row reads: make "Other", the category as the model ("Other Family sedan"), every accepted year, petrol except the electric one. The car model search leaves them out. The car model table joins the demo reset's KEEP list. | 04 §7.6, `20261223730000_b57_vehicle_categories.sql` |
