# b27-trip-first-read

The trip page reads once more when its first answer is lost on its way.

## CHANGELOG

### Fixed

- B27: the trip page no longer shows "Something went wrong" because one answer was lost on its way; it asks once more first.

## AI-USAGE

| Date           | Step | What was done                                                                                                                           |
| -------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B27  | Cloud thread (Claude Opus): why one "not found" read as a fault in run 53290788599, and one silent retry of the trip page's first read. |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full     |
| -------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Sat 2 Jan 2027 | B27 | Asked for by the PC manager for the student: when the first `get_trip` of a trip loses its answer (`network` or `unknown`), it is sent once more, silently, with its own 10 s. Not after a timeout, a filter's block or a refusal the app knows by its code, and not on a later read. Cause, read in the code and likely for the one case seen: Expo's Android fetch marks a body that never came as complete, and the client turns a 404 with an empty body into an empty success. | 05 M26; `useTrip.ts` |
