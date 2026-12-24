# b94-place-search

B94 (X7): place-name search. The database part: `search_places`, the `locality` kind it alone reads, behind
`features.place_search` (off). The town names themselves are not seeded yet.

## CHANGELOG

### Added

- B94: searching the map by a place's name (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                    |
| --------------- | ---- | -------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B94  | Cloud thread (Claude Sonnet): the search read and the locality kind, test-first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B94 | Decided by Claude: a `locality` row is read by the search only; area labels, the quote's labels, the pin screen's list and the console's places keep what they showed, and the console cannot change one.                                                                              |                  |
| Thu 24 Dec 2026 | B94 | Decided by Claude: 2 to 60 characters, 60 searches a minute per member, names that start with the words first.                                                                                                                                                                         |                  |
| Thu 24 Dec 2026 | B94 | Decided by Claude: hyphens, apostrophes and repeated spaces read as one space, and a name of close spelling (trigram word similarity 0.45, five letters or more) is found after the exact ones. A member can still read locality rows from the table, as any open place (public data). |                  |

## steps-status

```yaml
steps:
  B94:
    status: in-progress
    notes: 'the search read and the locality kind; the town names from OpenStreetMap and the app search bar are left'
```
