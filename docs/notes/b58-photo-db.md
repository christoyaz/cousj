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

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                              | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B58 | Decided by Claude: every replaced, removed or deleted photo is queued by one trigger on profiles; Remove photo works with the extra off; no photo consent record.                                                                                                                                     | review-log X1-10 |
| Thu 24 Dec 2026 | B58 | The student, Thu 24 Dec 2026: profile photos go ahead with the drafted privacy-notice paragraph and no consent switch; the paragraph is published only once all it promises is built and tested and the backup period is confirmed.                                                                   | 08 §20.9         |
| Sat 26 Dec 2026 | B58 | The student's delegate, Sat 26 Dec 2026: suspended, banned and leaving members may remove their own photo, never set a new one; a copy frozen in an open report's evidence stays under its own retention. Also yes, the same day: a member who has not finished first run may remove their own photo. | 03 §1.2          |
