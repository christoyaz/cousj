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

| Date            | Id  | Decision                                                                                                                                                                                                                                             | Recorded in full |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B94 | Decided by Claude: town names from Overture Maps (ODbL, credited in NOTICE), since the Lebanon OpenStreetMap extract could not be downloaded from a cloud session.                                                                                   |                  |
| Sun 27 Dec 2026 | B94 | Decided by Claude: a town that a place within 3 km already names is not loaded (case, hyphens, "el"/"al" and doubled letters aside), so the search offers it once; a closed place or a gate does not count, and "El Hamra" is kept as a second name. |                  |
| Mon 28 Dec 2026 | B94 | Decided by Claude: Ketermaya, Oumaya, Saqi Richmaya and Place Béchara El-Khoury are left out, since the deletion privacy test searches every table for the demo member's names and these hold them. The test is unchanged.                           |                  |
