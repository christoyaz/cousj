# b44-list-campuses

C07 part 1 (design 06 §9.7, §10): the campuses list read for the console, `admin_list_campuses()` (migration
`20261222170000_c07_admin_list_campuses.sql`). A moderator or an admin (MFA, recent SSO) reads every `campuses` row,
closed ones included, with the fields the edit form needs (`id`, `code`, `name`, `short_name`, `aliases`, `address`, the
reference point and the outline as GeoJSON, `active`, `sort`) and the counts the list shows: trips departing in the next
168 hours (not cancelled or lapsed, the Overview's predicate), active series, open passenger pins and active gates, and `geofence_kind` (`outline` or `fallback`). Counts
only: no member, no pin; not audited. Rows come in `sort` then `code` order. Nothing writes yet: `admin_upsert_campus`
(with the `updated_at` its optimistic check needs, which `campuses` lacks today), the places calls and the C07 page follow
in their own pull requests. Proven by `77-admin-list-campuses.test.sql` (17 checks) and the generated matrix test.

## CHANGELOG

### Added

- C07: `admin_list_campuses()`, the console's campuses list with its form fields and counts (database only; the page
  follows).

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B44  | Cloud thread (Claude Sonnet): the campuses list read for console page C07 (DB). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Tue 22 Dec 2026 | B44 | Decided by Claude (technical; C07 part 1): the list counts active series (status `active`, not paused or ended), open pins that have not expired, trips departing in the next 168 hours that are not cancelled or lapsed and active gates; the list carries the form's fields too (06 §10 says "every `campuses` row + counts"), so the edit form needs no second read. | 06 §9.7, §10     |

## steps-status

```yaml
steps:
  B44:
    status: in-progress
    notes: 'C07 part 1: admin_list_campuses (database); open: admin_upsert_campus with campuses.updated_at, the places calls, the C07 page, then the calendar (C08) and the rest'
```
