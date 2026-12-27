# b71-price-reads

B71, first server piece (extra X3): the two member reads of a seat's cost share and the preview before publishing.
`features.pricing` stays off, so each answers nothing. No screen yet.

## CHANGELOG

### Added

- The app can read what a seat costs a rider and how it was worked out (switched off).

## AI-USAGE

| Date            | Step | What was done                                                  |
| --------------- | ---- | -------------------------------------------------------------- |
| Sat 26 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): the price reads, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B71 | Decided by Claude (technical): the three read limits are the settings `limits.price_*_per_10min`; the preview is priced with the rules in force now and the departure's peak. | x3-pricing §4.1  |
