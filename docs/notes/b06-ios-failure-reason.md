# b06-ios-failure-reason

A failed flow of the signed-in iPhone run now says at which step it stopped (issue #74, B06).

## CHANGELOG

### Added

- B06: when a signed-in flow fails on a simulator, the lane's step log names the failed step's number and command type, without any of its text.

## AI-USAGE

| Date            | Step | What was done                                                                                           |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the signed-in run printed no reason for a failure; it now names the step. |
