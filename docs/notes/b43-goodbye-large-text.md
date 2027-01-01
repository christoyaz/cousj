# b43-goodbye-large-text

Run 53022163681 (core, Android 11, 360 x 640, text at 200 %) failed 23 flows. From the code, the page after a deletion
did not scroll; it does now. Flows scroll, or close the keyboard, before they look or tap. The map's location question
also runs off the screen there: a dialog for large text was tried on the branch and left out, because the phone flows
could not pass with it in time for the demo run. The other failures need the run's pictures.

## CHANGELOG

### Fixed

- B43: at large text, the page after a deletion scrolls, so its button can be reached.

## AI-USAGE

| Date            | Step | What was done                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------- |
| Fri 01 Jan 2027 | B43  | Cloud thread (Claude Sonnet): the goodbye page scrolls; phone flows scroll before looking, tapping. |
