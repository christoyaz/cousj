# b31-trip-page-states

The trip page (M26) and Find passengers (M28) keep a way out in every state: a floating round Back button over the driver and passenger page, a placeholder after 300 ms while the first read runs, and an error page with Back when the read fails, instead of a blank screen (found in the screen-state audit of 24 Dec 2026). Back goes to the previous screen, or home when there is none; Find passengers falls back to its trip.

## CHANGELOG

### Fixed

- Mobile: the trip page (M26) has a Back button in every state, and its first read and Find passengers' (M28) show a placeholder after 300 ms and a Back control when the read fails, in place of a blank page.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B31  | Cloud thread (Claude Sonnet): trip page and M28 Back and loading states. |
