# b71-price-sheet

M19's cost share row opens its sheet (05 M19): the suggestion, a lower amount from US$1.00 in 5 cent steps, Free, and
Done. A driver known to have no car publishes a free ride while cost sharing is on. A retry of an unanswered publish sends the choice it went with. `publishTrip` and `publishSeries` send `p_price_mode` and `p_price_cap_minor`; the server checks them. Not yet
there: the sheet's "How is this calculated?" link (no working is parsed before publishing). Cost sharing stays off.

## CHANGELOG

### Added

- A driver can lower a seat's cost share or make the ride free before publishing (switched off with cost sharing).

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B71-M1 | Decided by Claude: a free ride's sheet offers "Share the cost" in place of "Free", since the design names no way back; an amount at or above the suggestion is no choice; a new car or the way back drops an amount the driver chose, as it belongs to one car's sum. | This row         |

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): M19's sheet to lower or free a cost share. |
