# b23-staging-demo-reset

The demo data reset for staging (B23, design 09 §4.6 and §5.7): `infra/scripts/demo-reset.sh`, built and proven in the cloud VM, not run on staging and not wired into the deploy.

Notes as built:

- `infra/scripts/demo-reset.sh [reset | check]` is a host script (it was already in `HOST_SCRIPTS`; `deploy.sh` and `lib/` are unchanged, so no re-bootstrap). It refuses unless the host's `APP_ENV` is `staging` and `KEYCLOAK_ISSUER_URL` is `https://idp.<PUBLIC_BASE_DOMAIN>/realms/usj-dev`, takes the deploy lock, builds the SQL with `tools/seed/seed.ts` in the release's pinned Node image (no network, read-only, uid 1000, the release mounted read-only; the host has no Node), then sends `begin; <wipe> <seed> commit;` (`check`: `rollback;`) to `psql` as `supabase_admin` on its standard input, with the wipe of the earlier part (`tools/seed/demo-wipe.sql`, PR 648).
- `pnpm demo:reset --target staging` still refuses, and now says where the script is.
- Proofs: `tools/checks/demo-reset-script.test.ts` (16 tests, a stub Docker that runs the real seed generator and keeps what psql would read).
- Owed to the next PR (stacked on this one): stop `auth`, `rest` and `functions` during a `reset` and empty the `exports` bucket. Until then a request that is in flight during a reset could write a row for a member the wipe deleted, and a member's export file stays in storage. Not built: design 09 §5.7's `logs` argument, and the nightly's restricted key with its sudoers line (the student's).
- Not proven here: a run on the staging host itself (Compose, the image pull, `supabase_admin` over the real container, GoTrue reusing a seeded identity, S-SEED-1). The legal text for the live-location notice and `features.live_location` are not part of the seed, so DS-07's live sharing still refuses on staging until they exist.

## CHANGELOG

### Added

- B23: `infra/scripts/demo-reset.sh` replaces staging's members' data with the fictitious demo dataset in one transaction (`check` rolls it back); not run on staging yet.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the host script of the staging demo reset and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                            | Recorded in full                                          |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Tue 22 Dec 2026 | B23 | Decided by Claude (technical): the staging reset deletes member data under `session_replication_role = replica` in one transaction with the load, keeps a pinned list of reference tables, and has a `check` mode that rolls back; it is run by the student, not wired into the deploy, until the student says yes. | `tools/seed/demo-wipe.sql`, `docs/runbooks/demo-reset.md` |
