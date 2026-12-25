# 03 · Secrets and configuration

> Sources: design 01 §6.1 to §6.5; `infra/scripts/env-assemble.sh`, `gen-secrets.sh`, `lib/gen-values.sh`, `preflight.sh`, `lib/common.sh` (`env_lint`, `env_get`); `infra/compose/.env.example` and `staging.plain.env`; the staging runbook `docs/runbooks/staging-host.md` (step 11); ADR 0022; the generated configuration reference (CR, `docs/generated/config-reference.md`, 09 §9.3). Written at: B52 (core draft), B108 (final, proven by the DG rehearsal).

**Draft status.** This chapter is written from the staging host's scripts and runbook. It names variables and says where each one goes; it never shows a value, and no value belongs in this guide, in git or in a pull request. A line marked UNVERIFIED has no run behind it; B108's rehearsal on a fresh host settles it.

## What this chapter does

It says what is configuration and what is secret, where each kind lives, how the host's one environment file is made and checked, and what a deployment does with it. It stops at the file: the server is chapter 02, the first deployment is 06a, rotating a value is chapter 11.

## The four kinds of configuration

| Class                                    | Where it lives                                                                                                           | Secret?                                                              | Changed by                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------- |
| C1 build-time public                     | EAS environment variables (`EXPO_PUBLIC_*`) for the app; the console reads `config.js` on the host (see below)           | Never. An `EXPO_PUBLIC_*` value is inlined in clear text in the app. | A new build                                           |
| C2 server secrets and deploy-time values | The host's `/opt/cousj/.env`; GitHub environment secrets; EAS credentials; Supabase Vault for what Postgres itself needs | Yes                                                                  | The operator of the host, by hand (STI in production) |
| C3 business settings                     | The `app_settings` table                                                                                                 | No                                                                   | An administrator, through the audited console         |
| C4 public runtime settings               | `app_settings` rows marked public, read through `get_public_config()`                                                    | No                                                                   | An administrator, through the audited console         |

Design 01 §6.1 has the full table. This chapter is about C2. C3 and C4 are the administrator's (AG 07); how a deployment sets the few values that tell Postgres which environment it is in is under "What a deployment does with the file" below.

## The environment file

**One file holds every C2 value of the host: `/opt/cousj/.env`.** It is owned by `root`, mode `0600` (`host-audit.sh` checks both). The scripts never `source` it: they read it line by line with `env_get`, so nothing written in it can run as a command, and they never print a value; a message names a variable, never its content.

**The strict format.** Compose and the scripts must read every line the same way, so `env_lint` (run first by `preflight.sh` and by `deploy.sh`) refuses a file that leaves this subset and names the line and the variable, never the value:

- a blank line, or a full-line comment starting with `#`;
- `NAME=value`, where the value is printable ASCII with no space, no `#`, no `$`, no quote and no backslash (it may be empty);
- `NAME='value'` on one line, with no `'` and no backslash inside: the form for JSON and for values with spaces;
- `NAME="value"` on one line, with no `"`, `$`, backslash or backtick inside;
- `NAME` in capitals, digits and `_`, each name once; no `export `, no indent, no space around `=`, no carriage return (save the file with Unix line ends), no comment after a value.

**The names.** `infra/compose/.env.example` lists every name the host's file may hold, with the comment above it, and no value. The generated configuration reference (annex) is built from it. The file has two parts: upstream Supabase's own self-hosting variables, and the CoUSJ block of design 01 §6.2.

## Making the file

On the staging host one script writes the whole file. On production STI decides how its own file is made (its vault, its own tooling): the names, the format and the checks below are the same, and the staging plain values are not.

### 1. `env-assemble.sh` (once, as root)

From a checkout of the commit on the host, after the bootstrap (chapter 02) and before the first deployment:

```
sudo mount -o remount,hidepid=2 /proc      # skip it if the bootstrap already did
sudo infra/scripts/env-assemble.sh
```

The `hidepid=2` line matters because, for a few seconds, a secret is on the command line of upstream's key scripts; it hides other accounts' processes from `/proc`.

The script copies every name of `.env.example` in order and fills it from three places:

1. **The plain values**, from `infra/compose/staging.plain.env`: the host name, the compose profiles, the URLs, the sign-in provider and its allow-lists, the limits. No secret is in that file. A name with an empty value there is deliberately empty.
2. **Fresh random secrets**, made by `lib/gen-values.sh` (`openssl rand`): `POSTGRES_PASSWORD`, `DASHBOARD_PASSWORD`, `SECRET_KEY_BASE`, `REALTIME_DB_ENC_KEY`, `VAULT_ENC_KEY`, `PG_META_CRYPTO_KEY`, `LOGFLARE_PUBLIC_ACCESS_TOKEN`, `LOGFLARE_PRIVATE_ACCESS_TOKEN`, `S3_PROTOCOL_ACCESS_KEY_ID`, `S3_PROTOCOL_ACCESS_KEY_SECRET`, `MINIO_ROOT_PASSWORD`, `INTERNAL_FUNCTIONS_SECRET`, `BAN_HASH_KEY`, `OPS_HEALTH_TOKEN`, `RESTIC_PASSWORD`, and for the staging identity provider `KEYCLOAK_SECRET`, `KC_DB_PASSWORD` and `KC_BOOTSTRAP_ADMIN_PASSWORD`.
3. **The Supabase key set**: `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `JWT_KEYS`, `JWT_JWKS`, `ANON_KEY_ASYMMETRIC` and `SERVICE_ROLE_KEY_ASYMMETRIC`. Upstream's own scripts make them: `utils/generate-keys.sh` on the host, and `utils/add-new-auth-keys.sh` inside the Node image pinned by digest in `infra/compose/images.lock`, with no network, in a root-only scratch folder that is deleted whatever happens (ADR 0022). The clients get only the publishable key. `JWT_SECRET`, `ANON_KEY` and `SERVICE_ROLE_KEY` are legacy values that upstream still requires; no CoUSJ code uses them.

It writes the file `root:root 0600`, prints no value, and ends with a line such as `filled N names; type these 8 by hand: …`. The eight names are the ones only the operator has:

| Name                     | What it is                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DUCKDNS_TOKEN`          | The token of the free DuckDNS name (`dns-update.sh` reads it from the file itself). The scripts install the DNS timer on every host and refuse any name that is not `<name>.duckdns.org`, so on a production host the timer fails every 5 minutes (chapter 02; UNVERIFIED how STI switches it off).                                                                                                |
| `EXPO_ACCESS_TOKEN`      | The Expo token that sends pushes (enhanced push security is on; `docs/runbooks/push-credentials.md`).                                                                                                                                                                                                                                                                                              |
| `STAFF_PERSONA_PASSWORD` | The private password of the two console staff accounts (the moderator and the administrator of the demo data), 16 to 128 characters of letters, digits and `. _ ~ + = -`. With the Keycloak profile on, preflight refuses one that holds the public persona password or is outside that shape; an empty value only warns, but `demo-reset.sh` then refuses to run (`docs/runbooks/demo-reset.md`). |
| `ACME_EMAIL`             | The contact address for the TLS certificates (chapter 04).                                                                                                                                                                                                                                                                                                                                         |
| `RESTIC_REPOSITORY`      | The backup repository, `azure:<container>:/<path>` (chapter 09).                                                                                                                                                                                                                                                                                                                                   |
| `AZURE_ACCOUNT_NAME`     | The storage account of the backups.                                                                                                                                                                                                                                                                                                                                                                |
| `AZURE_ACCOUNT_SAS`      | A container-scoped SAS token (preferred).                                                                                                                                                                                                                                                                                                                                                          |
| `AZURE_ACCOUNT_KEY`      | The account key, the fallback. Type one of the two; leave the other blank.                                                                                                                                                                                                                                                                                                                         |

Then `sudo nano /opt/cousj/.env` and type them. **Copy every value of the file into the password manager now**: nothing else keeps them. A lost `RESTIC_PASSWORD` means every backup is unreadable, so it is kept in two places (chapter 09).

**It never overwrites.** If the file exists the script stops. `--force` writes a new file and keeps the old one beside it as `.env.replaced-<UTC time>`, a copy of every old secret: delete it once the new file runs. New secrets would lock a running database out, so `--force` is for a rebuild, not for a rotation.

**A new name needs a home.** The script refuses (and its tests fail) if a name is in `.env.example` and is neither in `staging.plain.env`, nor generated, nor one of the eight typed names, nor the one rule-empty name (`OPENAI_API_KEY`: `preflight.sh` refuses any value, since no data goes to an AI service). A pull request that adds a name states which of these it is.

### 2. `gen-secrets.sh` (a terminal-only print)

`infra/scripts/gen-secrets.sh` prints fresh random values, grouped by name, to a terminal only (it refuses a redirect or a pipe) and keeps nothing. It prints every generated name at once, so it serves the case where one secret is replaced by hand (take the line you need), and STI may use it to make the values of a production file. It does not make the Supabase key set; use upstream's two scripts for that.

## What `preflight.sh` refuses

`sudo infra/scripts/preflight.sh` must print `preflight: OK` before the first deployment, and `deploy.sh` runs it again before it changes anything. It prints the names of what to fix, never a value. It refuses:

- a file outside the strict format (above);
- `APP_ENV` other than `staging` or `production`, a `PUBLIC_BASE_DOMAIN` that is not a lower-case host name, and `PUBLIC_HOST_MODE` other than `subdomains`;
- in production: the `idp-dev`, `mockwallet` or `waf` profile, the identity-provider site, Keycloak, and any sign-in provider but `azure` (`AUTH_PROVIDER` and `AUTH_ALLOWED_PROVIDERS`); the identity-provider profile and its site must otherwise go together;
- `EDGE_SITE_SCHEME` with any value (it is derived from `EDGE_TLS_MODE`: leave it empty), and, with the Keycloak profile on, a `STAFF_PERSONA_PASSWORD` that holds the public persona password or is not 16 to 128 characters of letters, digits and `. _ ~ + = -`;
- an empty required variable (the list depends on the profiles: for example the Keycloak names when `idp-dev` is on, the Azure names when `AUTH_PROVIDER=azure`);
- a secret that still holds an upstream or local default value (compared by SHA-256, so no default is written in the script) or a placeholder such as `your-…` or `change-me`;
- `INTERNAL_FUNCTIONS_SECRET`, `BAN_HASH_KEY`, `OPS_HEALTH_TOKEN` or `KEYCLOAK_SECRET` shorter than 32 characters, and a value of `KC_DB_PASSWORD`, `INTERNAL_FUNCTIONS_SECRET` or `BAN_HASH_KEY` outside letters, digits and `._~+/=-` (they travel inside quotes to `psql`);
- `COMPOSE_PROFILES` without `core`; with `idp-dev` on, `KEYCLOAK_ENABLED` other than `true` or an issuer other than `https://idp.<PUBLIC_BASE_DOMAIN>/realms/usj-dev`;
- `SUPABASE_PUBLIC_URL` or `API_EXTERNAL_URL` that does not follow `PUBLIC_BASE_DOMAIN`, a `SITE_URL` that is not `https://` (and, below, one that is not `www` of this domain), and e-mail, phone or anonymous sign-up set to anything but `false` (empty is accepted);
- a `TRUSTED_PROXY_CIDRS` entry that is wider than a /8 (IPv4) or /16 (IPv6), and an edge rate limit that is not a positive number;
- a value in `OPENAI_API_KEY`;
- sign-in settings outside design 08 §5.1 and §5.3: the provider switches and `AUTH_ALLOWED_PROVIDERS` disagreeing, a tenant or e-mail domain of another environment, a redirect entry other than this environment's two, `JWT_EXPIRY` other than 3600 or `GOTRUE_SESSIONS_TIMEBOX` other than 720h, a `SITE_URL` other than `https://www.<PUBLIC_BASE_DOMAIN>`, or one of the three `AUTH_ALLOWED_*` lists written with spaces or empty entries.

`preflight.sh signin-check` runs only the sign-in rules and reads Auth's live settings: it prints PASS or FAIL per rule name, changes nothing and prints no value (the command for a host that does not have these rules yet is in `docs/runbooks/staging-host.md`).

The wallet exception that design 01 mentions for production (`WALLET_ALLOW_MOCK`) is not built: `preflight.sh` refuses `mockwallet` there without it.

## What a deployment does with the file

`deploy.sh` (chapter 06a) reads the file and, after its checks, turns a few values into configuration that lives elsewhere. Each is checked for its shape first.

| From the file                                                                                | Goes to                                                                                                                                          | Why                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`, `AUTH_ALLOWED_PROVIDERS`, `AUTH_ALLOWED_TIDS`, `AUTH_ALLOWED_EMAIL_DOMAINS`       | Database settings `app.env`, `app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains` (set with `alter database`) | The sign-in hooks and the environment checks read them. No console user can change them; they are not in `app_settings`.                                                                                            |
| `INTERNAL_FUNCTIONS_SECRET`, `BAN_HASH_KEY`                                                  | Supabase Vault (`internal_functions_secret`, `ban_hash_key`; the functions' address is written beside them)                                      | Postgres calls the internal functions through `pg_net`; the ban list keeps only keyed hashes. Created once, updated when the file changes.                                                                          |
| `KC_DB_USERNAME`, `KC_DB_PASSWORD` (the `idp-dev` profile only)                              | Keycloak's own database and role in the stack's Postgres                                                                                         | The password follows the file at every deployment.                                                                                                                                                                  |
| `PUBLIC_BASE_DOMAIN`, `SUPABASE_PUBLISHABLE_KEY`, `APP_ENV`, `KEYCLOAK_ISSUER_URL` (staging) | The console's `config.js`, served by Caddy                                                                                                       | These four public names are all the console needs, so no `VITE_*` value is baked into the build. No secret can reach the file: each value is checked first and a refusal stops the deployment with nothing changed. |

Design 01 §6.1 also mentions `app.staff_mfa_required`. `deploy.sh` does not set it. The console's sign-in check reads it with a default of `on`: only the exact value `off` relaxes staff MFA, so an unset database setting keeps MFA required (migrations `b19_console_signin` and `b19_require_staff_sso`).

## Values that are not in the file

| Where                                                         | Names                                                                                                                                                                                                | Notes                                                                                                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub environment `staging` (branch `main` only)             | `STAGING_SSH_KEY`, `STAGING_HOST`, `STAGING_KNOWN_HOSTS`                                                                                                                                             | What the staging workflow needs to reach the `deploy` account (staging runbook step 13). The key can run `deploy.sh` and nothing else. |
| GitHub repository variable                                    | `STAGING_DEPLOY` (`on` turns the automatic staging deployment on)                                                                                                                                    | A variable, not a secret.                                                                                                              |
| GitHub environment `staging-e2e` (branch `main` only)         | `STAGING_RESET_SSH_KEY`, `STAGING_LOG_SCAN_SSH_KEY`, `STAGING_HOST`, `STAGING_KNOWN_HOSTS`                                                                                                           | The two nightly keys: one can only reset the demo data, one can only search the logs.                                                  |
| GitHub repository variables                                   | `STAGING_DEMO_RESET`, `STAGING_LOG_SCAN` (`on` turns each nightly job on)                                                                                                                            | Variables, not secrets.                                                                                                                |
| Expo project `@cousj/cousj`: EAS environments and credentials | `GOOGLE_SERVICES_JSON` (a file), `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_IDP_END_SESSION_URL`, `EXPO_PUBLIC_AUTHORS`; the Android keystores and the FCM key | Which profile reads which environment: `docs/runbooks/push-credentials.md` and `docs/runbooks/eas-keystores.md`; chapter 08.           |
| The backups' storage account                                  | The SAS token or the account key                                                                                                                                                                     | Typed in the host's file (above) and held in the password manager; no Microsoft Entra object is created for it.                        |

Production has its own holders for these (STI's vault, USJ's Expo and Firebase accounts, USJ's DNS instead of DuckDNS); design 01 §6.3 is the inventory. **Nothing is reused from staging: the production values are generated fresh at handover.**

## Changing a value

- **A plain value** (a URL, a limit, a profile): change `infra/compose/staging.plain.env` in a pull request, edit the host's file by hand to match, run `preflight.sh`, and deploy the same commit again so the change takes effect. The host's file is not rewritten by a deployment.
- **A secret:** follow chapter 11 (chapter 11 says what can be done today, secret by secret, and [RB-03](../runbooks/rotation.md) gives the order of work; it has never been run): where the new value is created, where it is put, how to check it, how to revoke the old one. Never run `env-assemble.sh --force` on a running host to change one secret: it would change them all, and a database that already exists keeps the old password.
- **A wrong or leaked value:** fix the file and deploy again; for a leaked deploy key, remove its line from `authorized_keys`, make a new pair and replace the GitHub secret (chapter 02).

## What never happens

- A secret is never written in git, in a pull request, a log, a chat or this guide. The repository's checks (`gitleaks`, `env:check`, `cleartext-guard`, the `.gitignore` rules) refuse the common ways.
- The AI assistant never creates, reads or edits the host's file, and never signs in to the host (design 01 §6.4).
- Apart from the few seconds of upstream's key scripts at assembly (above), no secret goes on a command line: `deploy.sh` hands secrets to `psql` on its standard input, and `dns-update.sh` reads its token from the file itself.

## Checklist

- [ ] `/opt/cousj/.env` exists, `root:root 0600` (`host-audit.sh`).
- [ ] The eight hand-typed names are filled (one of the two Azure credentials).
- [ ] Every value is in the password manager, `RESTIC_PASSWORD` in two places.
- [ ] `sudo infra/scripts/preflight.sh` prints `preflight: OK`.
- [ ] No `.env.replaced-*` copy is left on the host.
- [ ] The production file holds none of the staging values (STI).
