# b38-contest-sheet

B38 (DS-10), part 1 of 2: M41's pieces, the contest sheet, the offer rules and the write hook. Part 2 wires them into
the wrap-up (M40). Notes as built are in 05 M41 with part 2.

Owed (found in review): once `withdraw_contest` has a caller, `get_trip_wrap_up` must say a dispute was already opened on the
mark (the server's once-per-mark rule counts a withdrawn one), or the link would be offered again and refused.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the contest sheet (M41), its rules and write. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Recorded in full                  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude (design): M41 is built for the two subjects `open_contest` takes today (`passenger_no_show`, `driver_no_show`); the late-arrival contest ("Why were you late?") waits for the server (B38c part 2b: `late_arrival` is refused as `not_available`). The sheet's title for a no-show is "What happened at the pickup?" (05 gave only the late question). Split in two pull requests: the sheet, its rules and the hook (about 450 hand-written lines with tests), then the wiring into the wrap-up (about 300). | `docs/notes/b38-contest-sheet.md` |
