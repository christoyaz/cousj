# b29-stop-repeating

The driver stops a weekly trip from the cancel sheet (B29, S0-111).

## CHANGELOG

### Added

- B29: on a weekly trip, a driver cancels only that day or every week from then on.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the weekly scope on the driver's cancel sheet. |

## decisions-log

| Date            | Id       | Decision                                                                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B29-STOP | The scope choice starts on "Only <day>" and is offered while the viewed trip has not left and its series has not ended. The weekly stop names no passenger count; a late refusal about another trip asks the reason. It names no refund yet (X6 is not wired). While the series read runs, or when it fails, only this day is offered. | design 05 S0-111 |
