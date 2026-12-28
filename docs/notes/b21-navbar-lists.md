# b21-navbar-lists

The rest of the Android 11 navigation-bar faults (run 52243240956, PR 1305). The system's three buttons came out white
on our white pages in a phone set to dark: the app now asks for dark buttons and keeps React Native from picking by the
phone's theme. The notification list, both campus lists, Settings and the notification types ended under the bar; their
end padding now reaches above it. A native change, so it needs a new build. Not yet seen on a run or a phone.

## CHANGELOG

### Fixed

- B21: on Android the system's buttons are visible on light pages, and list ends are no longer under them.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B21  | Cloud thread (Claude Sonnet): dark system buttons and list ends above the Android bar. |
