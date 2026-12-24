# B58 — profile photo: storage and removal (X1, flag off)

## CHANGELOG

### Added

- The server can keep a member's profile photo and delete it when it is replaced, removed or the account is
  deleted (B58, behind `features.vehicles`, off).
- A photo upload that checks the member first and stores only the picture itself, with no location or camera
  details (B58, off).
- A photo is shown only to the member, to someone in a ride with them, or to someone who could find their trip in
  search (B58, off).

## AI-USAGE

| Date            | Step | What                                                                               |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B58  | Cloud thread (Claude Sonnet): the avatars bucket, set and remove, their tests too. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B58 | Decided by Claude: every replaced, removed or deleted photo is queued by one trigger on profiles; Remove photo works with the extra off; no photo consent record.                                                                   | review-log X1-10 |
| Thu 24 Dec 2026 | B58 | The student, Thu 24 Dec 2026: profile photos go ahead with the drafted privacy-notice paragraph and no consent switch; the paragraph is published only once all it promises is built and tested and the backup period is confirmed. | 08 §20.9         |
| Thu 24 Dec 2026 | B58 | Decided by Claude: jpeg-js 0.4.4 is vendored (no import from the network); the member's token goes to `begin_photo_upload` before the picture is read.                                                                              | ADR 0031         |
| Thu 24 Dec 2026 | B58 | Decided by Claude: a photo link counts against the search limits (60 in 10 minutes, 400 a day) on its own counter, so the app keeps each link until it expires.                                                                     | review-log X1-9  |
