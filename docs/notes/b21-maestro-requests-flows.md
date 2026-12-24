# b21-maestro-requests-flows

The Maestro flow `req-01` (design 05 §19.2).

## CHANGELOG

### Added

- B21: the Maestro flow `req-01` (the driver reads two requests, the mark for the verified requester only, and accepts one), and `requests/` in the workspace `config.yaml`. It is tagged `core` for the Android lane, is written from the screens on main and has not run on a device or an emulator. Left out: an assertion of the promise warning and `req-02` (the seed holds no two pending requests of one passenger on the same day and direction).

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flow req-01 and its config. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                       | Recorded in full                              |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude: `req-01` answers the late-arrival confirm sheet if it shows but does not assert the warning: it is expected with the straight-line quote, and depends on the route with a routed one; no run has confirmed it; `req-02` is not written until the seed (or a shared request sub-flow) gives one passenger two such requests. | e2e/maestro/requests/accept-with-warning.yaml |
