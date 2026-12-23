# b44-places-calls

C07 part 3 (design 06 §9.7 "Places", §10): the places calls of the console, migration
`20261222250000_c07_admin_places.sql`. `admin_list_places(p_campus_id, p_kind)` (moderator or admin) lists places, closed ones
too, for a campus and/or a kind (at most 500). `admin_upsert_place(p_place, p_expected_updated_at, p_reason)` (admin, MFA, a
reason) creates a place or saves the keys given: `kind` and `campus_id` are fixed after create, a `campus_gate` needs its
campus and must lie within 1000 m of the campus point (`gate_too_far`, 400, `detail` `distance_m` and `max_m`), also when it
moves; a stale `updated_at` is `version_conflict`. `admin_set_place_active(p_place_id, p_active, p_reason)` (admin) opens or
closes a place and never deletes. Audit rows `place.create`, `place.update`, `place.activate`, `place.deactivate`, with no
coordinate (a move is `moved_m`, the campus its code, a value the diff refuses is `"withheld"`). No foreign key references `places` (trip stops keep their own point),
so deactivating a gate shows no count first. The page follows. Proven by `79-admin-places.test.sql` (58 checks) and the
generated matrix tests.

## CHANGELOG

### Added

- C07: `admin_list_places`, `admin_upsert_place` and `admin_set_place_active`, the console's gates calls (database only; the
  page follows), and the error code `gate_too_far`.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the places calls for console page C07 (DB, critical). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B44 | Decided by Claude (technical; C07 part 3): all four place kinds can be saved (the page uses `campus_gate` now); kind and campus never change after create; `active` changes only through `admin_set_place_active`; a save that changes nothing is `invalid_input`; deactivating a gate shows no count first. | 06 §9.7          |
