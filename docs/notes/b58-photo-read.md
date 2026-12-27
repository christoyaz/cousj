# B58 — profile photo: who may see it (X1, flag off)

## CHANGELOG

### Added

- A short-lived link to a member's photo, given only to the member, to someone in a ride with them, or to someone
  who could find their offered ride in search (B58, behind `features.vehicles`, off).

## AI-USAGE

| Date            | Step | What                                                                                    |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B58  | Cloud thread (Claude Sonnet): get-media-url and its database check, on the latest main. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B58 | Decided by Claude: the search branch is one private helper beside `search_trips`; `search_trips` is made to call it in the piece that adds `has_photo`, so this piece leaves search as it is. | review-log X1-9  |
