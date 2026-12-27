# B58 — profile photo: the clean-up job (X1, flag off)

## CHANGELOG

### Added

- A five-minute job deletes the profile photos nobody holds any more: replaced, removed, left by a deleted account,
  or uploaded and never kept for over an hour (B58, behind `features.vehicles`, off).

## AI-USAGE

| Date            | Step | What                                                                               |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B58  | Cloud thread (Claude Sonnet): media-sweep and its job, rebuilt on the latest main. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                     | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B58 | Decided by Claude: an object of the photo bucket that no profile holds and that is over an hour old is deleted too; a run takes at most 100. | review-log X1-10 |
