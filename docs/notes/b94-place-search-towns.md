# b94-place-search-towns

B94 (X7): the demo seed loads Lebanon's town and village names into `private.place_names` for the place-name search
(`features.place_search` stays off).

## CHANGELOG

### Added

- B94: the town and village names the place search finds, in the demo data.

## AI-USAGE

| Date            | Step | What was done                                                        |
| --------------- | ---- | -------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B94  | Cloud thread (Claude Sonnet): the town list and its loader, on main. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                               | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B94 | Decided by Claude: town names from Overture Maps (ODbL, credited in NOTICE), since the Lebanon OpenStreetMap extract could not be downloaded from a cloud session.     |                  |
| Sun 27 Dec 2026 | B94 | Decided by Claude: a town name that a place already holds in the same district is not loaded, so the search offers it once; the same name in another district is kept. |                  |
