# b38-contest-wiring

B38 (DS-10), part 2 of 2: M41 opens from the wrap-up (M40). Notes as built are in 05 M41.

## CHANGELOG

### Added

- B38: the wrap-up offers the contest (M41). A passenger marked absent ("Something's wrong?") or a driver whose
  passenger said they did not come ("Contest the mark") gives a reason and an optional note; the seat then reads
  "Under review".

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B38  | Cloud thread (Claude Sonnet): the contest link and sheet wired into M40. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Recorded in full                   |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Tue 22 Dec 2026 | B38 | Decided by Claude (design): the two contest links are text buttons (role `button`, 48 dp), not role `link`; the contest sheet is shown inside the wrap-up's own `MandatorySheet` in place of the result (a second modal over it is unmounted by the bottom-sheet library's default `switch` stack, found in review from the library source and a stubbed run, not on a device), and a sent contest returns to the result, remembers the seat as under review and reads the wrap-up again; the contest scrolls inside a height bound (`MandatorySheet` no longer takes a drag on its content, which would have won the gesture from the scroll view) and Android back returns to the result. Owed: the wrap-up result's own list has no height bound (many seats or large text can cut off Done), the note field is not a `BottomSheetTextInput` so the keyboard may cover Send, and nothing was run on a device. The late-arrival contest and the withdraw call stay owed (the server's `late_arrival` is `not_available`). | `docs/notes/b38-contest-wiring.md` |
