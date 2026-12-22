# b23-reference-rows

The reference rows (the 9 campuses and the holiday calendar 2026-27) reach every deployed host. Staging was deployed with no campus (counts read 22 Dec 2026: campuses 0, holidays 0) because only `supabase/seed.sql` inserted them, `supabase db reset` loads that file on the local stack, and nothing in `deploy.sh` did. Not run on staging; `deploy.sh` and `lib/` are unchanged.

Notes as built:

- Route: a forward-only migration, `20261222160000_b23_reference_rows.sql`, rather than a `deploy.sh` step. `deploy.sh` already applies pending migrations before the smoke test, so staging and production get the rows at their next deploy with no host bootstrap. Both inserts end in `on conflict ... do nothing` and nothing updates: a campus an admin renamed or closed keeps its values, and a row an admin deleted is not brought back, because a migration runs once (a step on every deploy would bring it back).
- `supabase/seed.sql` no longer holds the rows (a `db reset` runs the migrations first, so the same plain inserts in both would collide); it keeps a header saying where they went, and `supabase/seed/local-placeholders.sql` is unchanged. Faculties and places are not seeded anywhere and are not here. The tests that read the rows (`campus-seed.test.ts`, `seed.test.ts`) and NOTICE's ODbL line now name the migration.
- `infra/scripts/smoke.sh` counts the active campuses as `postgres` and fails the deploy (so it rolls back) when the answer is not a number or is zero. `smoke.sh` runs from the release folder, so no host re-bootstrap is needed.
- Proofs: `tools/checks/reference-rows.test.ts`; on the local stack, `pnpm db:reset` gives 9 campuses and 17 holidays, running the migration a second time on an untouched database inserts 0 rows, and on a database where a campus was renamed and closed it keeps the edit; `pnpm db:test` passes (314 files). Not proven: the deploy on staging.

## CHANGELOG

### Fixed

- B23: the 9 campuses and the holiday calendar are now inserted by a migration, so a deployed host has them (staging had none); `smoke.sh` fails a host with no active campus.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the reference rows as a migration, `seed.sql` emptied, the smoke check. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                 | Recorded in full                                            |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Tue 22 Dec 2026 | B23 | Decided by Claude (technical): the reference rows reach hosts through a forward-only migration with `on conflict do nothing`, not a `deploy.sh` step: no host re-bootstrap, no overwrite of an admin's edit, no resurrected deleted row. | `supabase/migrations/20261222160000_b23_reference_rows.sql` |
