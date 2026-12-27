# b97-extras-switches

B97: the console may switch four X7 extras on and off. Every switch stays off. The step's status is unchanged.

## CHANGELOG

### Added

- B97: an admin can turn notification choices, place search, the statistics page and the offline trip card on or off from the console; all are off.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B97  | Cloud thread (Claude Sonnet): four X7 switches made editable, database test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                            | Recorded in full  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Sun 27 Dec 2026 | B97 | Decided by Claude: `admin_stats`, `notification_preferences`, `offline_card` and `place_search` are editable before the X7 gate, as urgence and ratings were; so B93's "the B97 gate migration makes it editable and turns it on" no longer includes the turning on (X7-8 amended). Turning one on still waits for the gate.                                        | review log, X7-8  |
| Sun 27 Dec 2026 | B97 | Decided by Claude: read-only still are group chat (reports not landed), instant booking (not finished) and saved rides (job cost not measured, no try-again state for the alert, no privacy notice sentence). Owed at the gate: town names for place search, immediate clearing of the offline card, and a privacy notice sentence for stored notification choices. | 03 §1.6, as built |
