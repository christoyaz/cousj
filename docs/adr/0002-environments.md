# ADR 0002: the environments (local, ci, staging, production) and where each setting lives

- **Status:** accepted, Thu 24 Dec 2026 (Claude's technical call, logged in the decisions log; the table of
  design 01 §5.1 is the source, this record fixes the names and the rules that follow from it, and the
  amendments since)
- **Step:** B22 (the carried item of the B01b audit: ADR 0001 kept this number free, 09 §9.5 names it, decisions
  log Sat 17 Oct 2026; BUILD-STEPS B16 to B22 gave it to the staging host, and ADR 0017 deferred it to B16c)
- **Design:** 01 §5 (environments), §6 (configuration and secrets), §8 (identity per environment); 09 §5.7;
  ADR 0017 (the staging host), ADR 0020 (the staging deploy gate)

## Context

CoUSJ runs in four places. The design describes them in tables (01 §5.1), and several later records changed one
cell each (the staging host, the deploy gate, no error-tracking server). A reader taking over the project, or
STI adopting it, needs one short answer to: which environments exist, what differs between them, and where a
given setting is changed.

## Decision

1. **Four environments, fixed names.** `local`, `ci`, `staging`, `production`. The mobile app builds with the
   profiles `development`, `e2e`, `staging` and `production` (05 §18), and each sets `APP_ENV`; the hosted stack
   gets `APP_ENV` from the host's `.env`, and `deploy.sh` copies it into the database setting `app.env`
   (01 §6.1). No other environment is added without an ADR; a demo is the `staging` environment with its seed,
   not a fifth one.
2. **What differs, and what must not** (01 §5.1 is the full table):

   |          | local                                                | ci                  | staging                                                                              | production                        |
   | -------- | ---------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------ | --------------------------------- |
   | Supabase | CLI stack (`supabase start`, `supabase/config.toml`) | the same stack      | self-host compose (vendored, pinned; ADR 0017)                                       | the same compose                  |
   | Identity | Keycloak `usj-dev`                                   | Keycloak `usj-dev`  | Keycloak `usj-dev` only (no Entra test directory yet)                                | USJ's Entra only                  |
   | Data     | deterministic fictitious seed                        | seed and fixtures   | fictitious seed and demo reset                                                       | real members only                 |
   | Wallet   | MockWallet                                           | MockWallet          | MockWallet, « MODE TEST »                                                            | a licensed partner or off         |
   | Backups  | none (reseed)                                        | none                | nightly, encrypted, off-site (ADR 0021)                                              | WAL and nightly, off-site         |
   | Deploys  | `pnpm dev:up`                                        | pull-request checks | automatic after each change lands on `main`, until the student's rc.1 tag (ADR 0020) | only after the student's approval |

   The code is the same in all four: an environment differs by `.env` values, by `APP_ENV` and by public-config
   rows (01 §1.3 item 3). Code may read the environment to refuse or enable something (the demo reset runs on local and
   staging only and refuses `production`; some settings changes are refused in production; production mobile
   builds leave the identity provider's end-session off). The seed script itself has no environment check yet:
   it only refuses a database that already has accounts. By design (01 §1.3 item 4) production also refuses seed sentinels;
   no code check of that exists yet. Staging has no Entra test directory today (`AZURE_ENABLED=false` in
   `infra/compose/staging.plain.env`; runbook `staging-host.md`), unlike the plan of 01 §5.1. The guards that
   keep a development convenience out of the hosted environments run in CI: `cleartext-guard` (plain HTTP only
   in the development build), `profile-guard` (no production example turns on the `idp-dev`, `mockwallet` or
   `waf` profile by default), `compose-guard` and `env:check` (names only, no values).

3. **Where a setting lives** (01 §6.1's four classes, restated with the files):
   - **Build-time public** (API URL, publishable key, `APP_ENV`): the app's EAS profile variables and the
     console's `VITE_*` build values. On a host, the console's `/config.js` (written by `deploy.sh` from the
     host's public names) wins over the build, so one build serves any host. Never a secret.
   - **Deploy-time and secrets**: the host's `/opt/cousj/.env` (mode 0600), the GitHub environment secrets, EAS
     credentials and Supabase Vault for secrets Postgres itself needs. Only the student (staging) or STI
     (production) sets values. The repository holds names in the `.env.example` files, and the plain
     staging values in `infra/compose/staging.plain.env`.
   - **Local stack only**: `supabase/config.toml` configures the CLI stack used by `local` and `ci`. Staging and
     production do not read it. Their redirect allow-list and GoTrue settings come from the compose environment
     (`ADDITIONAL_REDIRECT_URLS`, `GOTRUE_*` names from the host's `.env`; a name left unset takes GoTrue's
     default; the authenticator factor's `MFA_TOTP_*` lines in the vendored compose are commented out, so
     GoTrue's default applies and setting the names in `.env` alone changes nothing). **Changing a plain hosted value is two acts:** a pull request edits
     `infra/compose/staging.plain.env`, and the student edits the host's `.env` by hand to match, because
     `env-assemble.sh` runs once (runbook `staging-host.md`, step 11). A change to local sign-in behaviour is
     made in `supabase/config.toml`, with a test in `tools/ci/gate-wiring.test.ts`.
   - **Business settings and public runtime config**: the `app_settings` table, edited through the audited
     `admin_update_settings` in the console; the public rows are served by `get_public_config()`.
4. **Promotion path.** A change reaches `staging` only by landing on `main` (a squash-merged pull request whose
   `ci-ok` is green); `staging` then deploys by itself, with a smoke test and a rollback (ADR 0020). It reaches
   `production` only by a release the student approves, run by USJ following the deployment guide. Nothing is
   deployed from a developer's machine, and no migration is applied by hand on `staging` or `production`
   (ADR 0017 item 6: `deploy.sh` applies each new migration file with `psql`).
5. **Fictitious data in every environment we run.** `local`, `ci` and `staging` hold only fictitious members
   (`.test` e-mail domains, X plates, no phone numbers). Real members exist only in `production`, which this
   project does not operate.

## Consequences

- One page answers "what is different in staging"; the design table stays the detailed source, and a change to
  a cell of it is recorded here or in a later ADR, not only in the decisions log.
- A new environment-dependent setting must say which of the four classes it belongs to; a setting that exists
  in `supabase/config.toml` and in the hosted compose must be changed in both places, and a hosted plain value
  needs the hand edit of the host's `.env` as well.
- This record has no new dependency, service or cost.
