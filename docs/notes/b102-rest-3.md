# b102-rest-3

Accessibility faults on the sheets, request pages and inbox, and Help's contest window (ported from the unlanded B102
pass).

## CHANGELOG

### Fixed

- B102: a failed live location grant and the trips a block will cancel are now spoken, a request's name is read as a
  button, a history card is one stop, a changed departure is read without the arrow, and the report sheet's two
  checkboxes keep 48 dp.
- B26: Help's answer about a driver who did not come says the server's contest window instead of a fixed
  "24 hours" (before sign-in it says "for a limited time").

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B102 | Cloud thread (Claude Sonnet): ported the unlanded accessibility pass, its tests in. |

## decisions-log

| Date            | Id   | Decision                                                                                                                            | Recorded in full     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Fri 25 Dec 2026 | B102 | Decided by Claude: when the name on a request page opens the person card it is a button, not a heading, so it is said as pressable. | a11y-annotations M29 |
