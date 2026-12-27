# B58 — profile photo: the upload (X1, flag off)

## CHANGELOG

### Added

- A photo upload that checks the member first and stores only the picture itself, with no location or camera
  details (B58, behind `features.vehicles`, off).

## AI-USAGE

| Date            | Step | What                                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B58  | Cloud thread (Claude Sonnet): media-upload and its database call, on the latest main. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B58 | Decided by Claude: jpeg-js 0.4.4 is vendored (no import from the network); the member's token goes to `begin_photo_upload` before the picture is read. | ADR 0035         |
| Sun 27 Dec 2026 | B58 | Decided by Claude: `svc.avatar_upload_begin` is dropped, not kept beside `begin_photo_upload`: nothing called it, and the extra is off.                | ADR 0035         |
