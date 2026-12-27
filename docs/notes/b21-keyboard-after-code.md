# b21-keyboard-after-code

The first run of the chained demo flow (run 52040905749, read by the PC manager) found that after the pickup code was
accepted the keyboard stayed open over the trip day's bar, so the driver saw neither Navigate nor Arrived. The field
was closed as it unmounted, which is too late on Android. The buttons that make a field go away now close the
keyboard while the field is still there: the pickup code's three, a confirmation sheet's action (cancel a trip,
interrupt it) and the contest's Send. Component tests only; not yet run on a device.

## CHANGELOG

### Fixed

- The keyboard no longer stays over the trip day's buttons after the pickup code, or after a sheet with a text field
  is sent.

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): keyboard closed by the buttons that make a text field go away. |
