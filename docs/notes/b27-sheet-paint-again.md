# b27-sheet-paint-again

A workaround for the modal sheets that vanished behind their scrim on Android.

## CHANGELOG

### Fixed

- B27: on Android, a modal sheet whose body went back to its closed place while it opened is drawn again about 250 ms later (a workaround).

## AI-USAGE

| Date           | Step | What was done                                                                                      |
| -------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B27  | Cloud thread (Claude Opus): the vanishing sheet's cause read from device logs, and its workaround. |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Recorded in full  |
| -------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Sat 2 Jan 2027 | B27 | Proposed by Claude, approved by the PC manager for the student: a WORKAROUND for the modal sheets that vanish behind their scrim on Android (React Native applies an older React tree after the newer one; run 53253113411). `SheetContent` changes one host prop 250 ms after the sheet opened, which makes one React commit. It repairs the opening about 250 ms later, does not prevent the swap, and covers the opening only. It needs `FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS` to stay false, and goes when React Native fixes both ways. | ADR 0013, point 6 |
