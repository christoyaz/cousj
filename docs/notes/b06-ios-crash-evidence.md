# b06-ios-crash-evidence

The iOS lane keeps why the app stopped (issue #74, B06).

## CHANGELOG

### Added

- B06: when a flow fails on a simulator, the iOS lane now keeps the app's crash report, and on the signed-out run its simulator log.

## AI-USAGE

| Date            | Step | What was done                                                                                                    |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the first iPhone run stopped with no reason kept; the lane now keeps the evidence. |
