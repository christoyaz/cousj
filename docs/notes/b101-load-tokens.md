# b101-load-tokens

B101, part 2a: the token tool for the load runs and the bulk data scripts. `tools/load/tokens.ts` signs fictitious demo members in the way the app does (GoTrue, the identity provider's login page, the PKCE code exchange) and writes their short-lived access tokens to one file outside the repository, mode 0600; `tools/load/paths.ts` refuses any path under the repository and follows symlinks. On staging the tool talks only to our staging API and identity provider, signs in at most 20 members, one every few seconds, and never a staff persona. `load/data/` holds the synthetic trips and requests, their clean-up and the pgbench script of the accept-and-chat write path (local stack only). Nothing in `supabase/` changes and nothing runs on its own: the runner and the scenarios that read the file come in the next parts.

## CHANGELOG

### Added

- B101: `node tools/load/tokens.ts --out <file> --count <n>` signs fictitious demo members in on the local stack (up to 40), or on our staging host (up to 20, never a staff persona), for the signed-in load scenarios; `load/data/` holds the bulk data scripts for local runs.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B101 | Cloud thread (Claude Sonnet): the token tool and bulk data scripts of part 2, cut from the load branch into 2a. |
