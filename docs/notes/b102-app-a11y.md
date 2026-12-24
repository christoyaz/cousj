# b102-app-a11y

The app faults the B102 accessibility pass proved without a phone.

## CHANGELOG

### Fixed

- B102: words that appear are now spoken (a refused quote, the new point under the pin, a map that cannot load, a
  failed live location grant, the trips a block will cancel, a changed seat number), and the page behind the
  notifications and consent sheets after publishing is out of the screen reader's reach.
- B102: the pin has the four move actions, a request's name is read as a button, a history card is one stop, a
  changed departure is read without the arrow, and the report sheet's two checkboxes keep 48 dp.
- B26: Help's answer about a driver who did not come says the server's contest window instead of a fixed
  "24 hours" (before sign-in it says "for a limited time").

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B102 | Cloud thread (Claude Sonnet): the no-phone accessibility pass, its tests and fixes. |

## decisions-log

| Date            | Id   | Decision                                                                                         | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B102 | Decided by Claude: one step of the pin's move actions (05 §14 2.1.1 gives no size) is 25 metres. | here             |
