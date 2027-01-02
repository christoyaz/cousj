# b27-sheet-summary-cap

At 200% text on a small phone the trip sheet's tall summary pushed the sheet's three heights to almost the whole
page, so the map and Back were covered and the handle did nothing visible. On the trip sheet only, and only at large
text, such a summary is now capped: three separate heights, the summary scrolling at full. The trip day sheets are
left alone, so that the pick-up code and buttons stay in view as they open. Where the bar is so tall that full would
leave no room to scroll, the sheet is as before. Checked by unit tests only, not yet on a phone or a run. Run
53022163681 also showed "Cancel my seat" out of reach; whether this changes that is not known until that flow is run
again. `find/search-request` raises the sheet only at large text, which the runner has
to tell it (`MAESTRO_FONT_SCALE`, branch `step/b21-flow-font-scale`); until that lands, the flow fails at 200% as on
main, and at normal size it checks what main checks.

## CHANGELOG

### Fixed

- B27: at large text, the trip sheet's summary no longer covers the whole page.

## AI-USAGE

| Date           | Step | What was done                                                                   |
| -------------- | ---- | ------------------------------------------------------------------------------- |
| Fri 1 Jan 2027 | B27  | Cloud thread (Claude Sonnet): the trip sheet's summary is capped at large text. |
