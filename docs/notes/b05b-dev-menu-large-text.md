# b05b-dev-menu-large-text

At font 2.0 on a small screen, the development build's first-run developer-menu notice has its « Continue » button
below the screen, so the flows never closed it and failed on the sign-in page (run 51802868294, the picture read by
the PC manager). The shared start step now waits for the notice's own text too and closes the sheet with back. It is
Expo's notice, not a fault of the app. Not yet run on an emulator. `back` closes the notice without finishing
it, so it returns after a restart that keeps the app's data (`auth/refused.yaml`), which is not covered. The selector
check's allow list gains the notice's text.

## CHANGELOG

### Fixed

- Phone flows close Expo's developer-menu notice at large text.

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B05b | Cloud thread (Claude Sonnet): close the developer menu at large text, not yet run. |
