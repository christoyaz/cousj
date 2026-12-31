# b06-ios-flow-permission

The signed-in iPhone flows start: their common first step gave the location permission a word Maestro refuses on a simulator (issue #74, B06).

## CHANGELOG

### Fixed

- B06: the signed-in iPhone flows no longer fail at the app's launch; the location starts denied with the word each phone knows.

## AI-USAGE

| Date            | Step | What was done                                                                                                                            |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the first signed-in iPhone run failed in all four flows; traced in Maestro's source to the launch command. |
