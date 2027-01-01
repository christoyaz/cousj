# 06a · First deployment

> Sources: design 09 §9.2 (06a), §6.2; design 01 §5.4.5; design 06 §5.7; `infra/scripts/deploy.sh`, `preflight.sh`, `smoke.sh`, `host-audit.sh`, `bootstrap-admin.sh`, `lib/host-install.sh`; the staging runbook `docs/runbooks/staging-host.md` (steps 13 to 15 and Verification); `.github/workflows/deploy-staging.yml`; ADR 0017, 0020, 0023. The first admin is design 06 §5.7, through AG 09. Written at: B52 (core draft), B108 (final; the DG rehearsal follows it). Updated Fri 1 Jan 2027 against `main`.

**Draft status.** The steps below follow the scripts as merged on `main`. The staging host runs `deploy.sh` through the `deploy-staging` workflow: run [53186058324](https://github.com/christoyaz/cousj/actions/runs/53186058324) (1 Jan 2027, commit `7249a4fa4`) ended with every `smoke.sh` line `PASS`, `smoke: OK` and `deployed`. That was a release onto a host that already ran CoUSJ. Nobody has walked a first deployment on a new host from this guide, no production host exists, and the DG rehearsal (B108; [its checklist](../runbooks/rehearsal-checklist.md)) has not run. A line marked UNVERIFIED has no run behind it.

## What this chapter does

It takes the prepared host (chapter 02) with its environment file (chapter 03) to a running CoUSJ: database, migrations, functions, scheduled jobs, the console, and a first administrator. After it, every later release is chapter 06b, and a failed one is chapter 06c.

## Before you start

- [ ] Chapter 02 is done: `sudo infra/scripts/host-audit.sh` fails only on the environment file (it does not exist before chapter 03).
- [ ] Chapter 03 is done: `/opt/cousj/.env` exists and `sudo infra/scripts/preflight.sh` prints `preflight: OK`.
- [ ] The public names of design 01 §7.1 (`api`, `console` and, on staging, `idp` under `PUBLIC_BASE_DOMAIN`) point to the host, and ports 80 and 443 reach it, so Caddy can obtain its certificates (chapter 04). On a first deployment `smoke.sh` waits up to two minutes for the first certificate.
- [ ] The host can reach `github.com` (the commit is fetched from the public repository), `registry-1.docker.io` (the Node image and the stack's images) and `registry.npmjs.org` (the console's packages, checked against the lockfile's hashes). It needs some 1 GB of disk for the console's package store and build, and at least 2.5 GB of available memory when the console is built: the deployment is refused, with nothing changed, below that.
- [ ] You know the commit to deploy: a full 40-character hash of a commit of `main`. The host refuses any other.

## How a deployment is started

The one entry point is `/opt/cousj/bin/deploy.sh`. It takes one request, `deploy <40-hex commit>`, and runs as root through the `deploy` account's one sudo line (chapter 02).

- **Staging, automatic.** After a change lands on `main`, the `deploy-staging` workflow asks the host over SSH to deploy that commit. It runs only when the repository variable `STAGING_DEPLOY` is `on` and the `staging` environment holds the three secrets of chapter 03. The first run can be started by hand: GitHub, Actions, `deploy-staging`, Run workflow (leave the commit empty for the head of `main`, or give one).
- **An administrator, by hand** (the first deployment on a new host, production): `sudo /opt/cousj/bin/deploy.sh <40-hex commit>` as `admin`. In production this is how STI deploys; the guide does not assume any workflow on USJ's side.

Only one deployment runs at a time (`/opt/cousj/deploy.lock`); a second one stops with `another deploy is running`, having changed nothing. A map or graph upload and the push test hold the same lock. From GitHub Actions, a `deploy-staging` run that finds the host locked tries up to ten times in all, 60 seconds apart, and never retries any other failure; the map and graph uploads have their own retries (3 and 6 attempts, 90 seconds apart).

## What the deployment does

In order. `deploy.sh` logs each step with a time stamp and never prints a value from the environment file.

1. **Checks the file.** `env_lint` (the strict format, chapter 03), then `APP_ENV` is `staging` or `production` and `PUBLIC_HOST_MODE` is `subdomains`.
2. **Fetches the commit.** Into a bare repository at `/opt/cousj/repo.git`, only from `main`: a commit that is not an ancestor of `main` is refused. It is unpacked to `/opt/cousj/releases/<commit>`. Docker Compose 2.24.4 or later is required.
3. **Runs the release's own `preflight.sh`** (chapter 03). The release's host scripts and systemd units are checked here too, and installed only after the smoke test (see below): a library or unit file outside the allowed lists, a link or a script with a syntax error refuses the deployment before anything changes (a top-level script that is not on the list is simply not installed).
4. **Builds the console on the host.** The host has no Node, so the console is built in two short-lived containers of the Node image pinned by digest in the release's `infra/compose/images.lock`: one installs the packages with no dependency script, with network; the other builds, with no network and no package store. Both drop every capability, have a read-only root, a memory and time cap, and see no host value and no Docker socket. The result waits in `/opt/cousj/console-incoming` with the public `config.js` (chapter 03); nothing from the environment file is baked into it. A failed build refuses the deployment with nothing changed (ADR 0023; chapter 07).
5. **Takes a dump before touching the database.** Every deployment, the first one included, writes `pg_dump -Fc` of the database to `/opt/cousj/backups/pre-deploy/<time>-<commit>.dump` (mode 0600; the five newest are kept). It is taken through the running release, or through the new one on a first deployment. This is the file chapter 06c restores from; the nightly backup of chapter 09 is separate.
6. **Prepares the database.** On the staging profile, Keycloak's own database and role. Then every migration of `supabase/migrations/` that is not yet in `supabase_migrations.schema_migrations`, in version order, each in its own transaction with its row written in the same transaction, so the Supabase tool reads the same history. Then the database settings, then, on staging only, the demo's charter and privacy notice (production gets none), then the Vault entries of chapter 03, and the closing of `pg_net` to members (the database's own role, `postgres`, keeps the right to call the functions. On a host that lacked it, pushes still queued are sent within minutes of its return, however old (reminders excepted, which are dropped when late), and jobs that had failed catch up and may notify about old events (to drop what is already queued, see below). A release's own copy of this script runs only from the deploy after the one that brings it, chapter 06b). On a first deployment the migrations are preceded by one more step: Realtime is started alone, and the run waits up to 300 seconds (`COUSJ_REALTIME_WAIT_SECONDS`) for it to create its own tables (`realtime.messages` and two functions); if they do not appear the deployment fails with `Realtime did not create realtime.messages…`, and the first-deployment rule below applies. Storage is started early in the same way, since one migration writes its bucket table: the run waits (`COUSJ_STORAGE_WAIT_SECONDS`, 300 by default) until that table exists and the migrations may write to it, or fails with `Storage did not create storage.buckets…`. Auth too is started early, since one migration makes a function that deletes from its session table: the run waits (`COUSJ_AUTH_WAIT_SECONDS`, 300 by default) until that table exists and the migrations may delete from it, or fails with `Auth did not create auth.sessions…`. Migrations are forward-only: there is no down-migration (design 09 §6.2).

   **A host that could not call its functions, with pushes queued and phones registered.** To drop what is already queued instead of sending it late, run this as the database administrator before the deployment that gives the right back (the messages stay in each member's inbox; it does not stop the notices the catching-up jobs make afterwards):

   ```sql
   update private.notification_outbox set status = 'cancelled', last_error = 'wake_was_closed'
     where status in ('pending', 'failed') and not_before <= now();
   ```

7. **Stages the functions.** Upstream's router and the release's Edge Functions, side by side in the functions folder.
8. **Starts the stack.** It builds the Caddy image, runs `docker compose up -d --wait --remove-orphans`, restarts Realtime, Auth, PostgREST (`rest`) and the functions runtime so they read the new settings and the staged functions, and waits for health again. Only then does it install the `cousj_tenant_guard` trigger and set the Realtime tenant's limits from `infra/realtime/tenant.json` (the `staging` limits, or the `production-pilot` limits when `APP_ENV` is `production`) in one transaction; it fails if the tenant `realtime-dev` is not private-only afterwards.
9. **Runs `smoke.sh`** against the real stack, through Caddy and the real certificate. A failed check fails the deployment.
10. **Switches.** Only after the smoke test passes: the release's host scripts and units are installed (chapter 02 and the staging runbook, step 14), the new console goes live (the old one is saved for `console-rollback`), the link `/opt/cousj/current` points to the release, and releases beyond the five newest are removed.

**If a step fails** from step 5 onward (the pre-deploy dump), the script puts the previous release back (its functions, its stack, its host scripts, its console) and fails the run. A failure in steps 1 to 4 changes nothing and rolls nothing back; many of these messages end with `nothing was changed` (for example `not enough memory for the console build (2446 MB available, 2560 MB needed): nothing was changed`, the figures are an example). On a first deployment there is no previous release: it stops the stack and keeps the data. Chapter 06c covers what to do next.

**The scheduled jobs.** There is no separate step: the migrations register the `pg_cron` jobs that run the product (for example `trip-tick`, `auto-close`, `outbox-sweep`, `push-receipts`, `materialise-series`, `moderation-expiry`, the hourly `export-sweep`, and the nightly `privacy-retention` and `core-invariants`). Each job takes the time as an argument and business time is Asia/Beirut (design 03 §6). The backup and restore-drill timers of chapter 09 are systemd timers on the host, installed by the first deployment of a commit that carries the units.

## What the smoke test checks

`smoke.sh` prints one `PASS` or `FAIL` line per check and ends with `smoke: OK`. It checks, among others, that:

- `/healthz` answers 200 without a key, is not cached, carries HSTS and has no `Server` header;
- the API root, Studio's routes and the pg-meta and analytics routes are not public (404), and the REST API refuses a call without a key (401);
- PostgREST answers `get_public_config()` with the publishable key, and the functions runtime serves our functions;
- the database has at least one active campus (the campuses and the 2026-27 holidays arrive by migration, so none of those is seeded by hand). The faculty list also arrives by migration (`20261223080000_b23_faculty_rows.sql`, B23), so the first-run **About you** page has its choices on a new host; the smoke test does not check it;
- `ops-health` refuses a call without its token and, with it, reports this release and a database that answers;
- Auth allows SSO only (no e-mail, phone or anonymous sign-up) and has a provider on;
- Realtime accepts private channels only, `pg_net` is closed to `anon` and `authenticated`, and the database can still queue a call to its functions (without that no push is sent). This last check can only pass once the host's installed `deploy.sh` leaves that right: deploy the release that changed the script first, then the one that added the check (chapter 06b);
- on staging, Keycloak publishes the public issuer and its admin routes are not public;
- the console's own origin serves its page with HSTS and a CSP that has no `unsafe-*` source and `frame-ancestors 'none'`. A first deployment prints `SKIP` instead, since the console is installed after this test.

It also calls `search-trips` and `trip-quote` once to load them, and prints a `WARM <function> answered <status>` line for each; these lines are not checks and never fail the run.

The TLS grade (testssl) and the Realtime non-member test are not in `smoke.sh`; they run against staging in the gates (B16c and later).

## After the deployment

1. **Check the host.** `sudo /opt/cousj/current/infra/scripts/host-audit.sh` now ends with `host-audit: OK`: the environment-file control passes, the deploy account has no Docker group, and its one sudo line is `deploy.sh`.
2. **Check the host's own scripts.** `ls -l /opt/cousj/bin` shows a link into `/opt/cousj/bin-releases/`, and `systemctl list-timers 'cousj-*'` lists the timers whose scripts exist in the release (the DNS timer, the backup and the restore drill; the DNS timer is installed on every host and only works with a DuckDNS name, see chapter 02).
3. **Check the jobs.** From the host, as `admin` (UNVERIFIED: not yet run on a host):

   ```
   sudo docker compose --project-name cousj --env-file /opt/cousj/.env \
     -f /opt/cousj/current/infra/compose/docker-compose.yml \
     exec -T db psql -X -U postgres -d postgres -c 'select jobname, schedule, active from cron.job order by jobname'
   ```

   Every job is `active`. `ops-health` (chapter 10) reports a job that stops running.

4. **Publish the legal texts** (production only; "The legal texts", below).
5. **Make the first administrator** ("The first administrator", below).
6. **Add the map files, the routing graph and the map settings** ("The map and the routing graph", below).
7. **Set the support address** ("The support address", below).
8. **First backup.** Run the first backup by hand and check it (chapter 09), so that the first night's timer is not the first proof.

## The legal texts (production)

A new production host has **no legal text**, so no member can finish first run. The project's demo texts are published only where `app.env` is `staging` or `local`; they are a draft USJ has not approved, and a production host never gets them. Three texts are needed:

- the **charter** and the **privacy notice**: first run asks the member to accept both;
- the **live-location notice**: without it no driver can consent to sharing their position, and so no driver can offer a trip.

(A wallet terms text belongs to extra X6, which stays off.)

No administrator can publish the first ones from the console, because a forward migration is how a new installation gets them (`private.publish_legal_document`, migration `20261223135000_b45_reference_data.sql`). Do this **after** the first deployment has succeeded, when `app.env` is already set. None of it has been run (UNVERIFIED).

1. USJ's legal service or DPO approves the three texts (chapter 12, row 4.5). The function refuses a text marked as a draft, or holding an unfilled `[blank]`.
2. Put the text in **USJ's own copy of the repository**, not in the project's public one: a migration there would also change the demo's public pages and fail the project's tests. In that copy, add one new migration, newer than the latest (`supabase/migrations/<YYYYMMDDHHMMSS>_b108_legal_texts.sql`). It publishes the charter first, then the privacy notice, then the live-location notice. The version numbers are ones the demo never uses; the guard keeps the texts off staging and local hosts:

   ```sql
   do $migration$
   begin
     if coalesce(current_setting('app.env', true), '') <> 'production' then
       return;
     end if;
     perform private.publish_legal_document(null, 'charter', 'charter@v100', 'Charter',
       $legal$<the approved charter, in Markdown>$legal$, 'Approved by <role> on <date>.');
     perform private.publish_legal_document(null, 'privacy_notice', 'privacy@v100', 'Privacy notice',
       $legal$<the approved privacy notice>$legal$, 'Approved by <role> on <date>.');
     perform private.publish_legal_document(null, 'live_location_notice', 'live_location@v100',
       'Live location while you drive',
       $legal$<the approved live-location notice>$legal$, 'Approved by <role> on <date>.');
   end
   $migration$;
   ```

   Keep the `$legal$` quotes: the page builder (`pnpm www:gen`) reads no other. Write the date as `2027-01-12` or in words; the function reads eight digits joined by dots or by dashes in the reverse order (`12-01-2027`) as a phone number and refuses the reason. Give a role, not a person's name.

3. That copy's tests will now turn red, and need USJ's own values: `tools/www/build.test.ts` lists the migrations that mention the legal texts, and holds the latest notice to `docs/sd/published/` and the versions in `tools/seed/seed.ts`; `pnpm www:gen` also needs the notice to keep the line `- Contact for questions and requests about your data: <address>` and a paragraph that starts `**What happens at once.**`.
4. Deploy that commit (chapter 06b). `deploy.sh` fetches the project's public repository unless told otherwise, so give USJ's copy **on every deployment**: `sudo COUSJ_REPO_URL=<the copy's URL> /opt/cousj/bin/deploy.sh <40-hex commit>` (UNVERIFIED: not run on a host). The host must be able to read that copy without a password, and the commit must be on its `main`. A migration runs once: if it was skipped because `app.env` was not `production`, it does not run again, and a new migration is needed.
5. **Check**, as the database administrator:

   ```sql
   select kind, version, published_at from public.legal_documents order by kind, published_at;
   ```

   The three rows are there. Then a test member's first run shows the charter and the privacy notice.

The public pages `https://www.<domain>/privacy/` and `/charter/` still answer 404 in production: `deploy.sh` copies `www/` only when `APP_ENV` is `staging` (chapter 07). Serving USJ's pages there is a change to the repository, **NOT BUILT**, and the store listing and Microsoft's registration need those addresses before they can use them.

## The first administrator

Nobody is an administrator until the host's owner makes one: there is no hidden account (design 06 §5.7). This is also the break-glass when every administrator is locked out.

1. **The person signs in once**, on the console (`https://console.<domain>`), so that their account and their identity link exist. They see "No access". The console's sign-in, second-factor, return and "No access" pages are built, but no console sign-in has been run on a host (chapter 07), so make this first sign-in in the mobile app, which creates the same account and link (UNVERIFIED). Before the next step they have signed USJ's staff confidentiality commitment (design 08 §13.1).
2. **Find their tenant id and object id**, both UUIDs. In production STI reads the Object ID in the Entra admin centre (Users, the person, Object ID) and the tenant id of USJ's directory. On staging, the Keycloak personas carry an `oid` attribute. **Never use an e-mail address**: it can change and is never used for authorisation (design 08 §5.2); the script refuses an argument that contains `@`.
3. **Run the script** on the host, as `admin` (UNVERIFIED: not yet run on a host). It runs from the deployed release, since the host's own script folder holds only the deployment scripts:

   ```
   rel=$(basename "$(readlink -f /opt/cousj/current)")
   sudo env COUSJ_RELEASE="$rel" \
     BOOTSTRAP_PSQL='docker compose --project-name cousj --env-file /opt/cousj/.env -f /opt/cousj/current/infra/compose/docker-compose.yml exec -T db psql -U postgres -d postgres' \
     /opt/cousj/current/infra/scripts/bootstrap-admin.sh --tid <tenant-id> --oid <object-id>
   ```

   The script finds the one identity link with that tenant and object id, and refuses if there is none (the person has not signed in yet), if the account is not active, or if the person is already an administrator. It writes the `admin` role and a `role.bootstrap` row in the audit log, with no actor and the reason "deployment bootstrap".

4. **The person signs in again** and sees the console (UNVERIFIED: no console sign-in has been run on a host by 23 Dec 2026). Granting later roles, the last-admin guard and a lost authenticator are in AG 09 (system administration).

## The map and the routing graph

A deployment brings no map: the app draws none until the map files are on the host and three settings point to them, and without a routing graph every distance and price is a straight-line estimate. The steps are the ones of [RB-TILES-REFRESH](../runbooks/tiles-refresh.md), [RB-OSRM-REFRESH](../runbooks/osrm-refresh.md) and step 16 of the [staging host runbook](../runbooks/staging-host.md); the monthly workflows that do them for staging do not exist on USJ's side. Both builds run **on a machine with Docker and a checkout of the repository, not on the host**. On staging the workflows have sent both; the commands by hand have not been run (UNVERIFIED).

1. **Build the map files**: `pnpm tiles:build` (writes `.tiles/`), then, with the date in the name of the `.pmtiles` file:

   ```
   tar -cf tiles.tar -C .tiles lebanon-<date>.pmtiles fonts sprites
   ```

2. **Build and check the graph**: `pnpm osrm:build`, then `node tools/osrm/check.ts --out .osrm` must pass. Then `tar -cf graph.tar -C .osrm/current $(ls .osrm/current)`; its date is in `.osrm/current/dataset.txt`. Check that the host has the disk and memory the build reports before sending it.
3. **Send them** (copy the two tars to the host), as `admin`, each as one quoted argument:

   ```
   sudo /opt/cousj/bin/deploy.sh "mapdata tiles <date> $(sha256sum tiles.tar | cut -d' ' -f1)" < tiles.tar
   sudo /opt/cousj/bin/deploy.sh "mapdata graph <date> $(sha256sum graph.tar | cut -d' ' -f1)" < graph.tar
   ```

4. **Point the app at the map.** In the console's **App settings** page, as an administrator, with a reason (no console sign-in has been run on a host, UNVERIFIED):
   - `map.tiles_url`: `pmtiles://https://tiles.<domain>/lebanon-<date>.pmtiles`
   - `map.glyphs_url`: `https://tiles.<domain>/fonts`
   - `map.sprite_url`: `https://tiles.<domain>/sprites/ofm_f384/ofm`

   `map.tiles_source` stays `self`.

5. **Check.** `/opt/cousj/mapdata.log` has a line for each; `curl -sI -H 'Range: bytes=0-6' https://tiles.<domain>/lebanon-<date>.pmtiles` answers 206; `ops-health` shows `osrm: true` (chapter 10); a phone with an app built for this host draws the map.

## The support address

`support.contact_email` ships **empty**, and while it is empty the app's Help page shows neither "Contact support" nor "Report a problem with the app", only the line "The support contact isn't available right now. Please try again later." As an administrator, with a reason, set it in the console's **App settings** page to the address USJ chooses (chapter 12, row 4.7). Use a plain address (letters, digits and `. _ + -` before the `@`, at most 64 of them): the console saves others that the app then ignores. Nothing refuses a host that never saved one; only a later save of an empty value is refused in production. No console sign-in has been run on a host (UNVERIFIED). Check: the Help page, in an app built for this host, shows "Contact support" (the app's server address is fixed at build time, chapter 08). Do not write the address in the repository.

## Verification

- `sudo infra/scripts/preflight.sh` printed `preflight: OK` before, and the deployment's log ends with `deployed <commit>`.
- Every `smoke.sh` line reads `PASS`, and the run ends with `smoke: OK`.
- `readlink /opt/cousj/current` names the release you asked for.
- `sudo /opt/cousj/current/infra/scripts/host-audit.sh` ends with `host-audit: OK`.
- The first administrator signs in to the console and sees its pages.
- The mobile app reaches the host: a member signs in on the phone (staging: through Keycloak). Device behaviour is checked in the phone sessions of the gates, not by this chapter.

## Rollback

A deployment that fails by itself puts the previous release back; on a first deployment it stops the stack and keeps the data (above). To go back by hand, or to undo a deployment that passed its smoke test, see chapter 06c. To start over on an empty host, rebuild it (chapter 02) and restore a backup (chapter 09), or run the first deployment again: the migrations that already ran are not run twice.
