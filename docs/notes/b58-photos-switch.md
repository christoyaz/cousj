# B58 — profile photos get their own switch (X1, off)

## CHANGELOG

### Changed

- Profile photos have their own switch, `features.photos`, off; turning cars on no longer opens photo upload or
  photo links (B58).

## AI-USAGE

| Date            | Step | What                                                                                      |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B58  | Cloud thread (Claude Sonnet): features.photos and the three photo calls that now read it. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B58 | Decided by Claude: photos are behind `features.photos`, apart from `features.vehicles`. Removing a photo (owner or moderator) needs neither switch. | 03 §1.6          |
