# b21-arrival-start-check

The arrival flow tapped Start trip and went straight to a 5-minute wait for Arrived, so a tap that did not go through
looked like a button that never opened.

## CHANGELOG

### Fixed

- B21: the arrival flow checks that Start trip went through before it waits for Arrived.

## AI-USAGE

| Date            | Step | What was done                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): a started-bar check in the arrival flow, with a test. Not run on an emulator. |
