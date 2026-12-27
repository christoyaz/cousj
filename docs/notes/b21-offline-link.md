# b21-offline-link

`offline/banner-and-queue` could not pass in the Android lane: the emulator reaches the local stack over adb, where
airplane mode cuts nothing, so a message "sent offline" would arrive. For that flow only, the runner now starts a
small server on the runner itself, which pauses and resumes the local API gateway when the flow asks. The flow then
proves that a message stays "Sending" while the server does not answer and is delivered once it does. It does not
prove anything about the phone's own offline state; a hand run without the server still uses airplane mode. Not yet
run on an emulator.

## CHANGELOG

### Changed

- B21: the offline chat flow can run in the Android lane.

## decisions-log

| Date            | Id  | Decision                                                                                                                                       | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B21 | Decided by Claude: in the Android lane the offline chat flow cuts the server (pauses the local API gateway), since airplane mode cuts nothing. | this note        |

## AI-USAGE

| Date            | Step | What was done                                                             |
| --------------- | ---- | ------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): a way to cut the server for one phone flow. |
