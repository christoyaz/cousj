# b44-upsert-campus

C07 part 2 (design 06 §9.7, §10, §5.6): the one write to `campuses` from the console, `admin_upsert_campus(p_campus,
p_expected_updated_at, p_reason)` (migration `20261222200000_c07_admin_upsert_campus.sql`). An admin (MFA, recent SSO)
with a reason of 10 to 500 characters creates a campus (always closed; a second save opens it) or saves the keys given.
`campuses.updated_at` is new and kept by the touch trigger: an update passes the `updated_at` it read, else
`version_conflict`; a create passes null. The code never changes. The point must sit in the Lebanon box (kept to 5
decimals), the outline is a valid GeoJSON polygon of up to 200 vertices that covers the point (null means the fallback
circle). Closing refuses `last_active_campus` (every active campus is locked first) and `campus_in_use` (detail `count`,
`trips`, `series`, `pins`: a trip not yet ended, an active series, an open pin). One `campus.create` or
`campus.update` audit row holds `{field: [before, after]}` for the changed fields only. `admin_list_campuses()` is
re-created through the same row builder (`private.campus_json`) so it returns `updated_at` too. The places calls (gates,
`gate_too_far`) and the page follow. Proven by `78-admin-upsert-campus.test.sql` (46 checks), `77` (17) and the generated
matrix test.

Notes as built: the database refuses a coordinate in an audit diff (`private.diff_ok`, 08 §13.4), though 06 §5.6 would
allow a campus's, so a move is logged as `reference_point_moved_m` (metres) and the outline as `outline` (`fallback`,
`outline`, `set`, `edited`, `cleared`); the higher rule (the database check, 08) wins. The typed `MOVE` for a move over
500 m stays the page's. A value the audit diff would refuse (a seeded address carries an eight-digit postcode) is logged as "withheld", as `admin_update_settings` does, so the save still works. Known limit: `publish_trip` and the pin call read `campuses.active` without a lock, so a trip written in the same instant as a close can land on the closed campus (a trigger that locks the campus would break tests that insert on closed campuses; left for a later step if it matters).

## CHANGELOG

### Added

- C07: `admin_upsert_campus()`, creating and saving a campus from the console (database only; the page follows), and
  `campuses.updated_at`.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the campus save call for console page C07 (DB, critical). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                            | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B44 | Decided by Claude (technical; C07 part 2): the campus audit diff logs a move of the reference point as `reference_point_moved_m` and the outline as a kind change, because the database refuses a coordinate in an audit diff (08 §13.4, higher than 06 §5.6); a new campus needs code, name, short name, address and point; a save that changes nothing is `invalid_input`; closing is refused while a trip is under way or ahead. | 06 §9.7, §5.6    |
