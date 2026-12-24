# b36-remove-passenger-client

B36, the driver removes one passenger (03 §4.2 `remove_passenger`; the RPC has been on main since B36 part 1). This part is
the api-client call `removePassenger` and `parsePassengerRemoved` in `@cousj/schemas` (the answer must be the same
booking, removed by the driver). The hook and the M26 "Remove {{name}}" row come in the next pull request.

## CHANGELOG

### Added

- B36: the app's api-client can call remove_passenger and checks the answer.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): remove-passenger api-client call and its parser. |

## decisions-log

| Date            | Id  | Decision                                                                                                                       | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (process): the remove-passenger work is two pull requests, the call (critical) and then the app (about 630). | this note        |
