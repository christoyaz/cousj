# b39-my-reports

B39: Profile's "My reports" row, and the `report.received` / `report.closed` notifications that already link to `/profile/reports`, no longer dead-end. `(app)/profile/reports` (M62b) re-exports `MyReportsRoute`: a card with its own bar (`ListPageFrame`, from the Blocked members PR), the existing `MyReportsScreen` fed by the new `useMyReports` (`list_my_reports` under the 10 s limit, aborted when the page is left, Try again), and Get help to M67.

Notes as built:

- Rows carry the category, the status (five stored statuses, three words) and the date sent; the target, the note and the outcome are never read into the page (08).
- Read only, no new i18n rows, no database change. Not checked on a device: Jest only.

## CHANGELOG

### Added

- B39: My reports opens from Profile (M62b).

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B39  | Cloud thread (Claude Sonnet): the My reports page from Profile, tests first. |
