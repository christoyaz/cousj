# b29-series-manage

B29 series management part a: pause, resume and end a weekly series (database).

## CHANGELOG

### Added

- B29: a driver can pause, resume or end a weekly series, and cancel its coming trips in the same call (database; no screen yet). Passengers get one push for the whole action.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B29  | Cloud thread (Claude Sonnet): pause_trip_series, resume_trip_series, end_trip_series, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                   | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B29 | Decided by Claude: pause_trip_series also takes p_reason_code, because a late cancel needs a code and 03 §4.2 listed only the text. All three calls take p_client_request_id (03 §1.4).                    | 03 §4.2          |
| Wed 23 Dec 2026 | B29 | Decided by Claude: a pause with an end date that also cancels trips cancels only the dates before the end date, since the series runs again from that date.                                                | 03 §4.2          |
| Wed 23 Dec 2026 | B29 | Decided by Claude: a suspended driver may end a series (the suspension has already paused it). Resume needs a member who can drive with the live-location consent, and refuses a series past its end date. | 03 §4.2          |
