# b15-reference-places

The public places reach every deployed host, not only the demo's.

## CHANGELOG

### Added

- B15: the public places (the pin picker's common spots) are reference data, loaded by a migration.

## AI-USAGE

| Date            | Step | What was done                                                      |
| --------------- | ---- | ------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B15  | The 51 public places as a reference migration, test first (Sonnet) |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical): the reference places keep the demo seed's ids, points and names, and the insert skips a place a host already has, so staging is unchanged. Four town points over 1 km off are corrected to the OpenStreetMap nodes on real servers; demo trips keep theirs. Three database test files now remove them in their own transaction, since they count places they set up. | 02 §14           |
