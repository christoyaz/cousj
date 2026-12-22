# b23-staging-demo-wipe

The wipe and the issuer option of the demo reset for staging (B23, part 1 of 2; design 09 §4.6 and §5.7). Nothing runs on staging and nothing is wired into the deploy: the host script `infra/scripts/demo-reset.sh` that sends this SQL to the staging database is part 2.

Notes as built:

- `tools/seed/demo-wipe.sql` deletes (not truncates: TRUNCATE refuses a table that a kept table points at, whatever its data) every table of `public`, `private`, `svc` and `wallet` except a KEEP list (`app_settings`, `campuses`, `faculties`, `holidays`, `legal_documents`, `places`, `job_runs`, `route_cache`), and the `auth` tables that reach `auth.users`. It runs with `session_replication_role = replica` (the append-only triggers refuse delete and truncate for everyone, 02 DM-12), put back to `origin` before the load, so the load runs under every trigger and constraint. It sets `created_by` and `updated_by` pointers of kept tables to null first (a setting's value stays, its "changed by" goes), refuses a several-column pointer from a kept table, and refuses unless the database's own `app.env` is `staging` (checked twice, the second time inside the deleting block together with the `replica` role, so a caller without `begin` or without ON_ERROR_STOP deletes nothing). It takes SHARE ROW EXCLUSIVE locks on every table first, so a writer still running is waited for and no row is left pointing at a deleted member, and it also wipes the three auth tables with no foreign key to the account (`audit_log_entries`, `flow_state`, `saml_relay_states`). A table added later that is not in KEEP is wiped, so a member's data cannot survive; a configuration table added later must be put in KEEP.
- `tools/seed/seed.ts` takes `--now`, `--issuer` (a realm URL, so staging's identities name the host's Keycloak and not the local one) and `--no-transaction` (the script without its own begin and commit, so a caller can wrap a wipe and the load in one transaction). `demoPlan`, `demoSql` and `demoScript` take an optional issuer, default the local one: `pnpm demo:reset --target local` gives the same bytes as before (`seed.test.ts` pins that the staging seed differs only by the realm).
- Not wiped, on purpose: the files in the storage buckets (an export's zip stays on disk although its `data_exports` row goes): part 2 empties the bucket through the Storage API.
- Proofs: `tools/seed/demo-wipe.int.test.ts` (9 tests on the local database, as `supabase_admin`, every run rolled back): tester and demo accounts wiped, the append-only audit rows gone, campuses, holidays, settings and legal texts kept, a setting's pointer at a deleted member cleared, refused for any `app.env` but staging, a refused or failed run changes nothing, the KEEP list pinned and every name in it a real table.
- Not here: the host script, its tests, the runbook and `pnpm demo:reset --target staging`'s message (part 2). Not proven: a run on the staging host itself.

## CHANGELOG

### Added

- B23: the wipe SQL and the realm option of the demo seed that a staging reset needs (the host script follows); nothing runs on staging yet.

## AI-USAGE

| Date            | Step | What was done                                                                                            |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B23  | Cloud thread (Claude Sonnet): the staging wipe SQL, the seed's issuer and no-transaction options, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                      | Recorded in full           |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Tue 22 Dec 2026 | B23 | Decided by Claude (technical): the staging reset deletes member data under `session_replication_role = replica` in one transaction with the load, keeps a pinned list of reference tables and clears kept tables' pointers at members; it runs as the database's superuser only on `app.env = staging`. This replaces, for the staging reset, the `cousj.allow_demo_reset` guard of design 02 §6.12.3 (noted there as built). | `tools/seed/demo-wipe.sql` |
