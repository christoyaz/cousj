# b38-live-notice-large-text

At 200% text on a small phone the live-location notice's buttons start below the screen. The flows looked for the
button only where it was already on screen, and only optionally, so they went on with the notice still up and failed
later at the wrap-up sheet. They now wait for the text, scroll to the button and fail at the notice if it cannot be
reached or does not close. In the app, a drag that started on the notice box was, by the code, taken by the sheet, so
the notice did not scroll: the sheet's content drag is now off for this notice (its handle, the scrim and back still
close it), as the contest sheet already does. The wording and the look are unchanged. Read from the code and checked
by component tests; not yet run on an emulator or a phone.

## CHANGELOG

### Fixed

- B38: a drag on the live-location notice scrolls it.

## AI-USAGE

| Date           | Step | What was done                                                                     |
| -------------- | ---- | --------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B38  | Cloud thread (Claude Sonnet): the flows scroll to the live-location notice's yes. |
