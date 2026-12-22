# b38-contest-late

B38 (DS-10), part 3: M41 for the driver's late-arrival mark, on the server of B38c part 2b-1 (`open_contest('late_arrival')`
and `mark_status` in the wrap-up). Notes as built are in 05 M41.

## CHANGELOG

### Added

- B38: the driver can contest a late-arrival mark from the wrap-up ("Why were you late?"), with a warning that the trip's
  passengers can read the note; the mark then reads "under review".

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): "Why were you late?" on the contest sheet. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full                 |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude (design): the late-arrival mark is the trip's, so M40 offers one contest link, on the first measured seat with a pending mark (05 drew one link per seat line); the sheet warns before the note that the trip's passengers can read it (02 §6.8.2, found by the server's review); a sent or `disputed` mark reads "mark under review" on every measured seat, and a passenger sees none of it. | `docs/notes/b38-contest-late.md` |
