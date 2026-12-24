# b15-quote-current-route

The driver's and the invite's quote measure the detour against the trip's stops as they are now.

## CHANGELOG

### Fixed

- B15: a quote after a cancelled seat now measures the detour and the arrival times on the stops that are left.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B15  | Cloud thread (Claude Sonnet): the quote measures against the current route. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B15 | Decided by Claude: the insert and invite quotes also route the current stops and measure the detour against that, not the stored totals; a stored leg counts only when its seq follows the previous live stop. One more OSRM route call per quote. Test fakes now answer the current route as their context stores it, and one call log gained the new call; the expected numbers are unchanged. | this row         |
