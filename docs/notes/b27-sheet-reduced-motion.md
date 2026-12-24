# b27-sheet-reduced-motion

With animations removed, the map sheet of the pin page vanished when the point's check ended.

## CHANGELOG

### Fixed

- B27: with animations removed on the phone, a sheet could vanish when its content changed; every sheet now snaps
  in 1 ms through the sheet library's normal path.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B27  | Cloud thread (Claude Sonnet): read the sheet library, kept every sheet off its reduced path. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                      | Recorded in full                    |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Thu 24 Dec 2026 | B27 | Decided by Claude: all sheets override the system's reduced-motion setting in the sheet library and snap in 1 ms instead. The cause inside the library is not proven; the phone flow map/no-map is the check. | `docs/design/05-mobile-app.md` §4.9 |
