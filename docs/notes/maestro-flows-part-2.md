# maestro-flows-part-2

DS-02, DS-03, DS-05, DS-06 and DS-11 fallback videos: three more Maestro flows of design 05 §19.2 (`pub-01`, `find-01`, `chat-01`).

## CHANGELOG

### Added

- B21: the Maestro flows `pub-01`, `find-01` and `chat-01`, a `common/set-time.yaml` sub-flow that sets a time field in the Android time dialog, and `publish/` and `chat/` in the workspace `config.yaml`. They are written from the screens on main and have not run on a device.

## AI-USAGE

| Date            | Step | What was done                                                                                        |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flows pub-01, find-01 and chat-01 and the docs line. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full        |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Tue 22 Dec 2026 | B21 | Decided by Claude: `pub-01` and `find-01` set their times through one sub-flow (`common/set-time.yaml`) that types into the Android time dialog's text-input mode, and stops in words on iOS (the wheels cannot be set; `find-01` may accept the time shown); `pub-01` shows the design's "infeasible promise error" as the inline fault under the arrive-by field (there is no separate screen), then publishes; `chat-01` asserts the quick-reply chips only when `QUICK_REPLIES=shown` (trip day, S0-120) and their absence otherwise (DS-05's state). All are UNVERIFIED until a phone or emulator run.                                                                                                                                                                 | e2e/maestro/config.yaml |
| Tue 22 Dec 2026 | B21 | Open gaps found while writing, not fixed in this pull request, kept so they are not lost: the seed has no `places` rows, so M17's common spots are empty and `find-01` cannot show DS-11's common spot (a seed piece is owed); M23 (results) and M26 (trip detail) draw no three-height sheet on main though design 05 says they do (sheet drift, so `map-01` cannot check them); the person card opened from a search row has no "Drives this trip every Monday" line (`PassengerTrip` passes `weeklyDays` null) that DS-03 lists; Home's map markers have no accessibility node; `chat-01` needs a booking between the two personas in the seed (the seed has two: Maya on Karim's TODAY and T1 trips, so the chat is found, but its chips show only on that trip's day). | e2e/maestro/config.yaml |
