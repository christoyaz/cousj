# b08b-session-read-during-write

Issue #818: a session read while the session is being written could answer "signed out".

## CHANGELOG

### Fixed

- B08b: reading the stored session while it is being written no longer answers "signed out" (#818).

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B08b | Cloud thread (Claude Sonnet): failing tests first, then one queue per stored name for #818. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                    | Recorded in full |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B08b | Decided by Claude (#818): LargeSecureStore runs its calls for one name one after another, across all its instances. An app killed between the two writes still leaves a session that does not open (signed out), as before. | This note        |
