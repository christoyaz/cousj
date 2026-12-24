# b06-ios-sheet-keyboard

A field in a bottom sheet on iPhone (B06, a reading of the app for iOS-only faults).

## CHANGELOG

### Fixed

- B06: on iPhone, a bottom sheet now rises above the keyboard when a field in it is focused (the seat request and ride request notes, a report, a contest, the pickup code, the driver's cancel reason and the interrupt note).

## AI-USAGE

| Date            | Step | What was done                                                                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B06  | Sonnet: read the app for iOS-only faults; test first, then `AppTextField` uses the sheet's input inside a sheet on iOS. Not seen on a device. |

## The sheet half

The pop-up sheets come back down once the iOS keyboard goes (`keyboardBlurBehavior`), the map sheet goes back to the
height it had, and a focused field that is removed closes the keyboard. Android is unchanged. No device or
simulator run has proven any of it.
