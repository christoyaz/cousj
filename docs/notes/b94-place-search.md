# b94-place-search

B94 (X7): place-name search. The database part: `search_places`, the `locality` kind it alone reads, behind
`features.place_search` (off). The town names are loaded by the demo seed, and the pin screen has the search bar.

## CHANGELOG

### Added

- B94: searching the map by a place's name (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B94  | Cloud thread (Claude Sonnet): the search read and the locality kind, test-first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B94 | Decided by Claude: a `locality` row is read by the search only; area labels, the quote's labels, the pin screen's list and the console's places keep what they showed, and the console cannot change one.                                                                                                                                                                                                                                                                                                                 |                  |
| Thu 24 Dec 2026 | B94 | Decided by Claude: 2 to 60 characters, 60 searches a minute per member, names that start with the words first.                                                                                                                                                                                                                                                                                                                                                                                                            |                  |
| Thu 24 Dec 2026 | B94 | Decided by Claude: hyphens, apostrophes and repeated spaces read as one space, and when no name holds the words, a whole name of close spelling is offered (trigram similarity 0.4, five letters or more). Known limit: some spellings stay too far apart ("Sayda" for Saïda); other-language names from the map extract can cover them when the towns are loaded. A member can still read locality rows from the table, as any open place (public data).                                                                 |                  |
| Thu 24 Dec 2026 | B94 | Decided by Claude: the app asks 400 ms after typing stops (at most 60 searches a minute); the search bar is hidden with the sheet at full, except with a screen reader on. The flag reader and the 10 s limit are the same files as B72's, so that whichever lands second keeps one copy.                                                                                                                                                                                                                                 |                  |
| Thu 24 Dec 2026 | B94 | Decided by the student (one more fix and one more check of the spelling match, typed by the PC manager). Decided by Claude: a name typed in one word is compared with every space taken out, at 0.5; at the same score the name closest as typed comes first.                                                                                                                                                                                                                                                             |                  |
| Thu 24 Dec 2026 | B94 | Known limit (last check, low): a name not loaded can be answered by a near one that shares its first words ("beit chabab" finding "Beit Chama"); the result shows its own name.                                                                                                                                                                                                                                                                                                                                           |                  |
| Thu 24 Dec 2026 | B94 | Decided by Claude (technical; the source suggested by the coordinator was the map tiles): the town names come from Overture Maps' divisions (OpenStreetMap, ODbL-1.0, a public bucket), because the tiles carry no district boundary and the design wants each town's district. Outside the nine districts the row says 'Other' and the app shows the district's own name. Loaded by the demo seed; 1,985 names in `supabase/seed/localities.json`. Cost $0; the licence is in `NOTICE`, and the results list credits it. |                  |
| Thu 24 Dec 2026 | B94 | Town data after review. By hand: entries that are not towns dropped; Beirut's point at the city centre; Saida, Byblos, Naccache and Hamra added as usual names. Known limits: the Beirut suburb Ain El Remmaneh is not in the source; a few villages carry two spellings; production gets no town names yet.                                                                                                                                                                                                              |                  |

## steps-status

```yaml
steps:
  B94:
    status: in-progress
    notes: 'database, town names and app search bar built; the town names for production and a device check are left'
```
