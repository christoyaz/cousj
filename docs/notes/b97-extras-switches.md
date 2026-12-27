# b97-extras-switches

B97: the console may switch the five built X7 extras on and off. Every switch stays off. The step's status is unchanged.

## CHANGELOG

### Added

- B97: an admin can turn saved rides, notification choices, place search, the statistics page and the offline trip card on or off from the console; all are off.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B97  | Cloud thread (Claude Sonnet): five X7 switches made editable, database test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                           | Recorded in full  |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Sun 27 Dec 2026 | B97 | Decided by Claude: group chat stays read-only until its report lands (PR 1301 and the app part), and instant booking until it is built. An editable switch is still off; turning one on waits for the X7 gate and its owed points. | 03 §1.6, as built |
