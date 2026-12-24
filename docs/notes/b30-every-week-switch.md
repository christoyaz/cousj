# b30-every-week-switch

The "Every week" switch on "Where to?" (M22, S0-90; demo scene DS-03).

## CHANGELOG

### Added

- B30: the "Every week" switch on "Where to?", kept with the search's results for the trip page.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B30  | Claude built M22's "Every week" switch, test first, after the local demo walk. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                        | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B30 | "Every week" on M22 does not filter the results: `search_trips` takes no weekly parameter, so the choice stays on the phone and is handed to the request sheet. | 05 M22           |
