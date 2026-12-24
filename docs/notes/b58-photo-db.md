# B58 — profile photo: storage and removal (X1, flag off)

## CHANGELOG

### Added

- The server can keep a member's profile photo and delete it when it is replaced, removed or the account is
  deleted (B58, behind `features.vehicles`, off).

## AI-USAGE

| Date            | Step | What                                                                               |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B58  | Cloud thread (Claude Sonnet): the avatars bucket, set and remove, their tests too. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B58 | Decided by Claude: every replaced, removed or deleted photo is queued by one trigger on profiles; Remove photo works with the extra off; no photo consent record while the student has not answered. | review-log X1-10 |
