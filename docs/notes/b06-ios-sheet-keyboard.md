# b06-ios-sheet-keyboard

A field in a bottom sheet on iPhone (B06, a reading of the app for iOS-only faults).

## CHANGELOG

### Fixed

- B06: on iPhone, a bottom sheet now rises above the keyboard when a field in it is focused (the seat request and ride request notes, a report, a contest, the pickup code, the driver's cancel reason and the interrupt note), and comes back down once the keyboard goes. No device or simulator run has proven it.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B06  | Sonnet: read the app for iOS-only faults; test first, then `AppTextField` uses the sheet's input inside a sheet on iOS. The sheets' side followed, so they come back down. Not seen on a device. |
