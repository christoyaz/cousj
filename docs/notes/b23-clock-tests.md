# b23-clock-tests

Three tests that failed once the clock passed a fixed date (main's manual nightly 51289775977, unit and db jobs, 23 Dec). Test files only; the app code was right and no assertion changed.

Notes as built:

- `apps/mobile/src/features/privacy/__tests__/ExportRoute.test.tsx` fixed `expires_at` at 2026-12-23T09:05+02:00, so after that moment the page showed "expired" and 13 of 29 tests failed. `requested_at`, `ready_at`, `expires_at` and `url_expires_at` are now offsets from `Date.now()` (1 h ago, 55 min ago, in 23 h, in 15 min).
- `supabase/tests/database/77-admin-list-campuses.test.sql` and `78-admin-upsert-campus.test.sql` copied a fixture pin with `expires_at = now() + 1 day` while its `needed_at` is tomorrow 08:00 Beirut. `passenger_requests_expiry_chk` refuses that every day after 06:00 UTC. The live pins now keep the fixture pin's own `expires_at`; the past pins (`now() - 1 hour`, `now() - 1 minute`) are unchanged.
- Sweep at 2027-01-05 12:00 UTC (VM clock moved, then restored): `jest` in `apps/mobile` 4322 passed, `vitest` in `apps/console` 536 passed, `supabase test db` 14889 passed (325 files). Nothing else failed the same way, so no other file changed. Not swept: functions, idp and int suites.

## AI-USAGE

| Date            | Step | What was done                                                                                                               |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B23  | Cloud thread (Claude Sonnet): clock-dependent fixtures in three tests, and a sweep at 5 Jan 2027 of the unit and db suites. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                       | Recorded in full                |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Wed 23 Dec 2026 | B23 | Decided by Claude: fixtures that expire are written relative to the clock, never as a fixed date, and a live pin copy keeps its source pin's own `expires_at`. | `docs/notes/b23-clock-tests.md` |
