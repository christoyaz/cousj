# c07-campuses-calls

C07 part 4a (design 06 §9.7, §10): the typed calls and answer parsers the Campuses page needs, no screen yet.
`@cousj/schemas` `admin-campuses.ts` parses the answers of `admin_list_campuses` (a row with its four counts),
`admin_upsert_campus` (the campus), `admin_list_places` and `admin_upsert_place` / `admin_set_place_active` (the place); a
malformed answer is null. `@cousj/api-client` `admin-campuses.ts` has `adminListCampuses`, `adminUpsertCampus`,
`adminListPlaces`, `adminUpsertPlace` and `adminSetPlaceActive`, each under the caller's abort signal, settled like the other
reads (the server's parsed error with its `params`, a fault, or `unknown`). A campus save sends only the keys that change and
`null` as the version to create. The place kind in this file is `AdminPlaceKind` (it includes `campus_gate`, which the
member's `PlaceKind` does not). Proven by the two new test files (49 tests).

## CHANGELOG

### Added

- C07: the console's typed Campuses and places calls and their answer parsers (no screen yet).

## AI-USAGE

| Date            | Step | What was done                                                                      |
| --------------- | ---- | ---------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the Campuses calls and parsers for console page C07. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (technical; C07 part 4a): a place's kind and district stay text in the parser, so the page labels a value this build does not know generically; GeoJSON is kept as the server sends it. | 06 §9.7          |
