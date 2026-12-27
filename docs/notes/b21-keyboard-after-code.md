# b21-keyboard-after-code

The first run of the chained demo flow (run 52040905749, read by the PC manager) found that after the pickup code was
accepted the keyboard stayed open over the trip day's bar, so the driver saw neither Navigate nor Arrived.
`AppTextField` did ask to close it as a focused field went away, but in a passive cleanup: by then React Native has
forgotten the input and the view's removal is queued, so nothing happens on Android. It now does so in a layout
cleanup, which covers every text field in a bottom sheet (pickup code, ask for a seat, post a request, report,
contest, cancel, interrupt). The pickup code's buttons, a confirmation sheet's action and the contest's Send also
close the keyboard at the press. Component tests only; not yet run on a device. Full screens outside a sheet were not
checked.

## CHANGELOG

### Fixed

- The keyboard is closed when a text field in a bottom sheet goes away, such as the pickup code once it is used.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the keyboard closes when a sheet's text field goes away. |
