# b22-container-names

The local stack's container names are written in one place (B22, a leftover of the B01b retro reviews).

## CHANGELOG

### Changed

- B22: `supabase_db_cousj` and `supabase_auth_cousj` were typed out in ten files under `tools/` (one of them built the name from the project id). They are now exported once
  from `tools/checks/lib/containers.ts` and imported by the others (`tools/security/db.ts` and `tools/keycloak/auth-gucs.ts`
  keep re-exporting them, so their own importers are unchanged). A test fails on any new copy under `tools/` and checks the
  names against the `project_id` of `supabase/config.toml`. No behaviour change.

## AI-USAGE

| Date            | Step | What was done                                                                                         |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B22  | Cloud thread (Claude Sonnet): one export for the local container names, test first (red), nine files. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                        | Ref                     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Thu 24 Dec 2026 | B22 | The container names go in `tools/checks/lib/containers.ts` (next to the repo helpers every tool already imports), not in `tools/security/db.ts`, so a tool does not import from the security folder for a name. Technical call. | BUILD-STEPS B22 carried |
