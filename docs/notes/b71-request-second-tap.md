# b71-request-second-tap

M27 sends the amount it showed. A dearer one is refused by the server; the sheet says so, reads the new amount and
waits for a second tap. Nothing changes while cost sharing is off.

## CHANGELOG

### Added

- If a seat's cost share went up before your request was sent, you see the new amount and send again (switched off
  with cost sharing).

## decisions-log

| Date            | Id         | Decision                                                                                                  | Recorded in full        |
| --------------- | ---------- | --------------------------------------------------------------------------------------------------------- | ----------------------- |
| Sun 27 Dec 2026 | B71-M27-01 | M27 does not wait for the amount before "Request a seat": a tap before it is read sends none (03 allows). | This row; x3 §3.3, §4.2 |

## AI-USAGE

| Date            | Step | What was done                                                     |
| --------------- | ---- | ----------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): the request sheet's second tap. |
