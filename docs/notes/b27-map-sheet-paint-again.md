# b27-map-sheet-paint-again

The workaround for vanishing sheets on Android, for the map screens' sheet.

## CHANGELOG

### Fixed

- B27: on Android, a map screen's sheet that went back to an older place as it opened or stepped between its heights is drawn at its own again about 250 ms later (a workaround).

## AI-USAGE

| Date           | Step | What was done                                                                                                  |
| -------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B27  | Cloud thread (Claude Opus): the vanishing sheet's workaround in the map screens' sheet, with its device proof. |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full  |
| -------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Sat 2 Jan 2027 | B27 | Proposed by Claude, approved by the PC manager for the student: `AppBottomSheet` gets the WORKAROUND of `SheetContent` too, since the trip page's sheet was lost for 2.7 s in 1 of 200 openings (run 53274537740). The grabber, a leaf that keeps its own state, changes one host prop 250 ms after the opening and after each step between the heights, on Android only. It does not prevent the swap and goes with the other one. | ADR 0013, point 6 |
