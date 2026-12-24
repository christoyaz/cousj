# b100-rcm-evidence

The control matrix records the proof that exists (B100).

## CHANGELOG

### Changed

- B100: the control matrix names the tests and runs that back each row, and says what each open row still lacks.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B100 | Cloud thread (Claude Sonnet): went through the 115 rows of `docs/rcm.yaml` and recorded evidence and open work. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                          | Source          |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Thu 24 Dec 2026 | B100 | Decided by Claude: a matrix row is `done` only when its whole text is proven. An app function with no recorded device or emulator run on `main`, and an access row with a review still open, stays `in-progress`. | `docs/rcm.yaml` |
