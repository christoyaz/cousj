# b14a-large-text-explainer

Run 53022163681 (core, Android 11, 360 x 640, text at 200 %, main 81727fd15) failed 23 flows. Two screens could not
be used from the code: the map's location question was a fixed card that ran under the sheet (above text scale 1.3 it
is now a dialog that scrolls; a product choice for large text only), and the page after a deletion did not scroll. Flows
now scroll, or close the keyboard, before they look or tap. Not yet rerun on a device. Cause still unknown, pictures
needed: the publish form's wait, the map zoom buttons, the inbox list, sign-out's browser page, the sign-in button
missed on first tries, the time dialog, Cancel my seat, the wrap-up sheet, marking absent and no-permission route.

## CHANGELOG

### Fixed

- B14a, B43: at large text, the map's location question and the page after a deletion can be read and answered.

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Thu 31 Dec 2026 | B14a | Cloud thread (Claude Sonnet): two screens scroll at large text; phone flows scroll before taps. |
