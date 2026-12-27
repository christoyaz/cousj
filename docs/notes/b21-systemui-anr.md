# b21-systemui-anr

In Android run 52115219776 (27 Dec, API 36) the emulator's own "System UI isn't responding" dialog stayed on screen and
all 35 flows failed behind it; the app was fine (the PC manager read the run's pictures, PR 1305). Before each attempt
the runner now taps that dialog's "Wait" until it stays away for 20 s, and names it in the summary. An app that stopped
responding during an attempt (Android's `am_anr` event, or its dialog still up) fails its flow, with no second run. A
dialog that appears during an attempt still fails that attempt. There is no separate wait for System UI before the
first flow: the same check runs before every attempt. Not yet seen on a run or a device.

## CHANGELOG

### Fixed

- B21: the Android phone run closes the emulator's own "System UI isn't responding" dialog before each flow.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Android runner closes the emulator's ANR dialog. |
