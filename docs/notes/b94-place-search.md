# b94-place-search

B94 (X7): place-name search, the database part: `search_places` and the town-name table it alone reads, behind
`features.place_search` (off).

## CHANGELOG

### Added

- B94: the server search for a place by its name (behind a flag, off).

## AI-USAGE

| Date            | Step | What was done                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B94  | Cloud thread (Claude Sonnet): the search read and the spelling match, test-first. |
| Sat 26 Dec 2026 | B94  | Cloud thread (Claude Sonnet): town names moved to their own table, on main.       |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B94 | Decided by Claude: 2 to 60 characters, 60 searches a minute per member, names that start with the words first; hyphens, apostrophes and repeated spaces read as one space.                                                    |                  |
| Thu 24 Dec 2026 | B94 | Decided by the student (one more fix and check of the spelling match): a close spelling is offered only when no name or area holds the words. Known limit: some spellings stay too far apart ("Sayda" for Saïda).             |                  |
| Sat 26 Dec 2026 | B94 | Decided by Claude: town names live in `private.place_names`, not as a `places` kind `locality` (review-log X7-5), so area labels, quotes, the pin list and the console's places need no change. Read by `search_places` only. |                  |

## steps-status

```yaml
steps:
  B94:
    status: in-progress
    notes: 'database on main; the app search bar, the demo town names (skip those already in places) and a device check are left'
```
