# b38-live-notice-large-text

At 200% text on a small phone the live-location notice's buttons start below the screen. The flows looked for the
button only where it was already on screen, and only optionally, so they went on with the notice still up and failed
later at the wrap-up sheet. They now scroll to the button and fail at the notice if it cannot be reached or does not
close. The app is unchanged: its sheet scrolls as a whole (the screen hierarchy of run 53059280107 marks the sheet
and the notice box both as scrollable). Not yet run on an emulator.

## AI-USAGE

| Date           | Step | What was done                                                                     |
| -------------- | ---- | --------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B38  | Cloud thread (Claude Sonnet): the flows scroll to the live-location notice's yes. |
