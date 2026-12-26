# b38-pt-pen-arr

B38/B38c, the penalty and arrival penetration cases of design 08 §25 (PT-PEN-01..03, PT-ARR-01..03) had no test that carried their names: the behaviour was already pinned under the T-ids of 03 §8.5 and design 02 (T-ARR-1, T-EVID-1, BK-7 and BK-12 cases). Found by the step check of 23 Dec.

Notes as built:

- Each case now names its PT id in the description of the assertion that proves it, in the files that already hold the fixtures (no second fixture, no duplicated test): `36-arrival-events` (PT-ARR-01: a coordinate or unknown key in the evidence is refused, 23514), `40-arrival` (PT-ARR-02: « Arrived » before the departure is `too_early`; PT-ARR-03: a replayed device event is accepted and stores and tells nothing more), `39-no-shows` (PT-PEN-01: « Absent » before it opens is `too_early`; PT-PEN-02: a second contest on a booking is `invalid_state`; PT-PEN-03: a contest past the window is `too_late`). No assertion was removed or changed, only its text; the plans are unchanged (44, 113, 176).
- Design 08 §25 wrote `duplicate` for PT-PEN-02. There is no such code (03 §1.3 has `duplicate_request` for requests and ratings) and 03 §4.7 gives `invalid_state` ("no open dispute on the booking"); the server answers `invalid_state` and pgTAP 39 pins it. The 08 row is corrected (03 wins over 08).
- Not done here: `security/pt-coverage.yaml` has rows for PT-ARR-01..03 but none for PT-PEN-01..03 (so on main already), and its coverage test does not list the PEN family; the three rows (`proven`, citing `39-no-shows.test.sql`) are a follow-up.
- Nothing in the app or the database changes.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the PT-PEN and PT-ARR cases named in their pgTAP assertions. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B38 | Decided by Claude (technical; B38 leftovers): PT-PEN-02's refusal is `invalid_state` (03 §4.7), not the `duplicate` that design 08 §25 wrote; the cases are named in the existing assertions, not re-built. | 08 §25           |
