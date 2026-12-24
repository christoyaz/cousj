# b36-edit-time-ui

B36 part 4d, the time fields of M30 (DS-09): on the Edit trip page the departure ("Leave at") and, to a campus, the
promise ("At CST by") are time fields. A changed time is quoted (`quoteEdit`, through `useEditQuote`), judged against
the promise as it will stand after the save, and sent to `update_trip` with the quote; a campus arrival after the
promise asks "Save anyway?" first and sends `p_ack_late_risk`. Moving the pin stays out (no M17 link here).
While "Save anyway?" is open the page behind is hidden from screen readers and takes no change, so what was judged is what
is sent; a save whose answer was lost (network, timeout) is sent again with the same quote and key (05 §7.3).

## CHANGELOG

### Added

- B36: a driver can change a scheduled trip's departure time and promised arrival from Edit trip; passengers are told
  as for any edit.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B36  | Cloud thread (Claude Sonnet): M30 time fields, `useEditQuote`, "Save anyway?" sheet. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B36 | Decided by Claude (product): M30 judges lateness itself (the quote's campus arrival after the promise as it will stand), since the quote's own flag is against the old promise; the point is not edited here. | 05 M30           |
