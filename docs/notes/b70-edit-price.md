# b70-edit-price

B70 part 2b, last server piece (extra X3): the driver lowers the price choice of a published or weekly trip.
`features.pricing` stays off, so the two keys are refused as before.

## CHANGELOG

### Added

- A driver can lower what riders share on a trip already published, never raise it (switched off).

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): the price keys of both edit calls, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                     | Recorded in full       |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): "lower only" orders the choice automatic, lowered, free. A weekly trip's lowered figure has no upper bound at the edit: each date takes the lower of the two. | 03 §3.8, x3-pricing §3 |
