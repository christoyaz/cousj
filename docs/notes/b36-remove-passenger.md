# b36-remove-passenger

B36, the driver removes one passenger (03 §4.2 `remove_passenger`; the RPC has been on main since B36 part 1, this is
its app side): the api-client call `removePassenger` with `parsePassengerRemoved` (the answer must be the same booking,
removed by the driver), the hook `useRemovePassenger`, and on the driver's trip page (M26) a red "Remove {{name}}" row
per confirmed passenger that opens the M31 sheet in its passenger wording. The terms are the server's
(`get_cancel_terms` by booking); a late removal asks for the reason and sends the acknowledgement of the terms shown.

## CHANGELOG

### Added

- B36: a driver can remove one confirmed passenger from a trip that has not started; the passenger is told.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B36  | Cloud thread (Claude Sonnet): remove-passenger call, hook, M26 rows and M31 passenger wording. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B36 | Decided by Claude (product): 05 draws no way for a driver to remove a passenger, so M26 gets a red "Remove {{name}}" row per confirmed passenger that reuses M31's sheet; the weekly scope waits for B29. Student may veto. | 05 M31           |
