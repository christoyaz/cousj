# b27-sheet-summary-cap

At 200% text on a small phone a very tall sheet summary (the trip's) pushed the sheet's three heights to almost the
whole page, so the map and Back were covered and the handle did nothing visible. Such a summary is now capped: the
sheet keeps three separate heights and the summary scrolls at full. A summary that fits under full is as before.
Checked by unit tests only, not yet on a phone or a run. Run 53022163681 also showed "Cancel my seat" out of reach;
whether this changes that is not known until that flow is run again.

## CHANGELOG

### Fixed

- B27: at large text, a very tall sheet summary no longer covers the whole page.

## AI-USAGE

| Date           | Step | What was done                                                              |
| -------------- | ---- | -------------------------------------------------------------------------- |
| Fri 1 Jan 2027 | B27  | Cloud thread (Claude Sonnet): a very tall sheet summary is capped at full. |
