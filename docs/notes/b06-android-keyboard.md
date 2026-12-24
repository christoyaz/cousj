# b06-android-keyboard

An Expo app is edge-to-edge on Android, so the window no longer resizes for the keyboard
(https://docs.expo.dev/guides/keyboard-handling/, read Thu 24 Dec 2026). PR 835 assumed it did.

## CHANGELOG

### Fixed

- B06: on Android too, fields in bottom sheets, the chat composer, the Edit trip note and the campus list are no longer under the keyboard. No device run has proven it.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B06  | Cloud thread (Claude Sonnet): one keyboard fix for both systems, tests first, not on a device. |
