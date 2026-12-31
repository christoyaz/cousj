# b27-sheet-large-text

Run 52359028862 (core, Android 11, 360 x 640, text at 200 %) stopped on several screens at things lower on the page.
Read from the code: one is an app fault. The map sheet's summary (the trip card on a trip) stood outside its scroll
view, so a tall one held what was under it, Cancel my seat among them, out of reach. It now scrolls with the rest.
The others sit on pages that scroll, so the flows scroll to them first. Not yet run on a device. Not covered, cause
not proven: the map zoom buttons under a tall sheet, the chat's Send button, the wrap-up sheet, the sign-in button
missed on some first tries, and the search results, whose own summary still does not scroll.

## CHANGELOG

### Fixed

- B27: at large text, what is under the map sheet's summary can be scrolled to.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Thu 31 Dec 2026 | B27  | Cloud thread (Claude Sonnet): the map sheet scrolls its summary; phone flows scroll to fields. |
