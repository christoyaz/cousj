# 07 · The console and the static pages

> Sources: design 06 §13.5 (the deployment guide holds the console's hosting, bootstrap and `app.staff_mfa_required`), design 06 §4.4–§4.5, §5.7, §6.2; design 08 §20.11 (the `www` static pages); 09 §9.2 names no design section. `infra/scripts/deploy.sh` (the console build and `write_console_config`), `infra/caddy/Caddyfile.tmpl`, `infra/caddy/sites/console.caddy`, `apps/console/`, the staging runbook `docs/runbooks/staging-host.md` (step 15), ADR 0022 and 0023. Written at: B52 (core draft), B108 (final, proven by the DG rehearsal). Updated Fri 1 Jan 2027 against `main`.

**Draft status.** The hosting half follows the scripts as merged. The console's pages are being built step by step, so which pages exist is the repository's, not this chapter's. A line marked UNVERIFIED has no run on a real host behind it; a line marked NOT BUILT describes something the design asks for that the repository does not have yet.

## What this chapter covers

Two things Caddy serves besides the API: the **admin console** (`https://console.<domain>`), the staff web application, and the **static pages** (`https://www.<domain>`), the public notices every store listing links to. Both are plain files on the host. Neither has a server of its own, and neither is ever built or edited by hand on the host.

Who does what. CoUSJ delivers the console's source and the deployment scripts; each deployment builds the console from the release. The host's owner (STI in production) decides who is made an administrator (chapter 06a), and whether the application's own second factor stays on (below).

## How the console gets onto the host

Nothing is uploaded. `deploy.sh` builds the console on the host from the commit being deployed (the full list of what a deployment does is in chapter 06a):

1. **Build.** After the preflight and before the database is touched, in two short-lived containers of the Node image pinned by digest in the release's `images.lock`: one installs the packages from the lockfile with no dependency script and a network, the next builds with **no network**. Both are capped (2.5 GB of memory, a heap of 1.5 GB, 20 minutes), run without capabilities or the Docker socket, and see none of the host's environment file. The deployment is refused, with nothing changed, when the host has under 2.5 GB of available memory. It also needs some 1 GB of disk for the package store and the build, which no check tests. The host reaches `registry-1.docker.io` (the image) and `registry.npmjs.org` (the packages, checked against the lockfile's hashes) (staging runbook, step 15; ADR 0023).
2. **The host's public values.** `deploy.sh` then writes `config.js` into the finished build. It holds only public values: the API address (`https://api.<domain>`), the publishable key (`SUPABASE_PUBLISHABLE_KEY`, public by design), the environment name (`staging` or `production`), and the IdP's end-session addresses (see below). It reads them from the host's environment file, refuses any that is not in its expected shape, and never writes a secret, so the same build runs anywhere.
3. **Go live.** Only after the smoke test passes, the finished build replaces the contents of `/opt/cousj/data/console` (the folder Caddy mounts, never renamed), the old contents are kept in `/opt/cousj/console-previous`, and the `current` link moves. A failure after that puts the previous console back with the previous release.

`smoke.sh` asks the console for its page and checks HSTS and the Content-Security-Policy. It runs before the new console goes live, so it reads the files of the previous deployment; on a first deployment there are none and it prints `SKIP`. Open the console after a release (chapter 06b's checklist): `https://console.<domain>` answers a page, not a 404.

### Putting a bad console back

A console that deployed but misbehaves can be put back alone, without touching the database or the API:

```
sudo /opt/cousj/bin/deploy.sh console-rollback
```

(on staging, `ssh deploy@<host> console-rollback`). It swaps the live and the previous console; running it again goes forward. The host's `config.js` is kept over the older console's. It rolls back only the console: a console that needs a newer database function than the one running is a release problem for chapter 06c. If a failed install could not restore the old console, a copy is left in `/opt/cousj/console-previous.new` for a hand copy, to be done **before** any further deployment or `console-rollback` (staging runbook, step 15).

### What Caddy sends with the console

`infra/caddy/sites/console.caddy` is the site body. It serves the files, compresses them, and sends these headers: HSTS, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` that denies location, camera, microphone, payment and USB, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` both `same-origin`, `X-Robots-Tag: noindex, nofollow`, and a strict Content-Security-Policy. The policy allows scripts and fonts from the console's own origin, a per-request nonce for styles, and connections only to `https://api.<domain>`: no third party, no WebSocket, no framing (`frame-ancestors 'none'`). Each page request gets a new nonce, so `index.html` is never cached, and neither is `config.js`; the hashed files under `/assets/` are cached for a year. A path that is not a file falls back to `index.html`, so a deep link works.

Because the console talks only to `https://api.<domain>`, a change of the API name needs a new `config.js` and a redeployment; nothing in the browser can be pointed elsewhere.

## What the console is allowed to do

The rules the design sets, so that an operator knows what to expect and what a defect would look like (design 06 §2, §4):

- The console **never writes a table directly**. Every change is an `admin_*` database call that checks the caller's role and writes an audit row.
- It keeps **no token and no personal data in the browser's storage**; the session lives in memory, with an idle sign-out after 15 minutes and an absolute limit of 8 hours. Every administrative call also needs a single sign-on in the last 8 hours.
- It never shows a member's coordinate.
- It shows « MODE TEST » on every wallet page.
- The API, not the console, enforces the roles: a hidden button is a convenience, not a control.

**What is built.** On Fri 1 Jan 2027 `main` has the console's shell and its public-configuration gate, the sign-in page `/login`, its return page `/auth/callback`, the second-factor page `/mfa`, the "No access" page `/no-access`, and the Overview, reports, contests, sanctions (warn, suspend, lift, ban), users, staff and roles, rules, App settings, and campus list and campus page (`/campuses`, `/campuses/:id`; an admin creates, edits, opens and closes a campus there) pages, the calendar `/calendar`, the audit log `/audit`, car reviews `/car-reviews`, pricing `/pricing`, the test wallet `/wallet` (marked « MODE TEST »), statistics `/stats` and unusual searching `/search-flags` (`apps/console/src/router.tsx`; some belong to extras that are switched off), behind a route guard, with Sign out in the top bar and the idle and 8-hour session limits. No sign-in through these pages has been run on a host (UNVERIFIED). The page for places is a later step (design 06 §3). Each page the console gains is released by the routine release; nothing in this chapter changes for it.

## The second factor: `app.staff_mfa_required`

Staff sign in through the IdP and then, in the console, with a one-time code from an authenticator application (Supabase Auth's TOTP). The database refuses a staff call without it, unless the database setting `app.staff_mfa_required` is exactly `off`. **A missing setting, or any other value, keeps it on** (it fails closed).

- **Default: on.** No script writes this setting: neither `deploy.sh` nor the migrations set it, and the design's wish that a deployment also write `on` (design 06, RQ-7) is NOT BUILT. Leave it unset.
- **Turning it off is STI's decision, in writing.** Design 06 §4.5 allows it only when STI confirms that the IdP already requires multi-factor authentication for staff accounts (for Entra, Conditional Access, which needs Entra ID P1 for the covered users, or security defaults), to avoid double prompts. Record the confirmation in the go-live checklist (chapter 12). Our recommendation: leave it on; two prompts for a handful of staff cost less than the risk.
- **Who can change it.** Only the database owner, never the console and never a staff role. If STI decides to turn it off, the statement is `alter database postgres set app.staff_mfa_required = 'off'`, run as the database owner (the way chapter 06a runs the first administrator's script, through the `db` container). It lasts across restarts and **is not undone by a deployment**; to turn it on again, set it to `on` or reset it. **UNVERIFIED:** no run on a host, and no runbook exists for the change.
- **See the state.** The console's System page is to show it (design 06 §3). Until then, `select current_setting('app.staff_mfa_required', true)` as the database owner shows `off` only when it was turned off; a null result means on.
- **A lost authenticator.** There is no self-service reset in version 1. Runbook [RB-MFA-RESET](../runbooks/mfa-reset.md): STI deletes the member's factor and the person's sessions with database access and writes the `mfa.reset` audit row by hand, with the ticket number as the reason; the person enrols again at the next sign-in.

## The first administrator

Nobody is an administrator until the host's owner makes one. The steps are in chapter 06a, "The first administrator": the person signs in once (no console sign-in has been run on a host, so make that first sign-in in the app; UNVERIFIED), then `bootstrap-admin.sh` is run on the host with the person's tenant id and object id (never an e-mail address). It runs from `/opt/cousj/current/infra/scripts`, since it is not one of the host's own scripts. The same script is the break-glass when every administrator is locked out. Before the role is granted, the person has signed USJ's staff confidentiality commitment (design 08 §13.1), and that is recorded in the go-live checklist. Later roles are granted in the console by an administrator (the console's staff page; AG 09, system administration).

## The static pages

`https://www.<domain>` serves the folder `/opt/cousj/data/www`, read only, with the headers of chapter 04. It is meant for the public pages that the app stores and the identity provider link to (design 01 §7.1, design 08 §20.11):

- the privacy notice and the community charter (the paths the registration of chapter 05, item 10, gives to Microsoft);
- the account-deletion page `www/delete-account`, which Google Play requires as a web link: it names CoUSJ as on the store listing, explains the in-app path and gives the support address for a member who no longer has the app (a request there is recorded by an operator on the server, through the same deletion flow, after a single sign-on check of the requester; there is no console tool);
- later, `.well-known/assetlinks.json` and `apple-app-site-association`, once USJ serves the claimed links (design 08 §5.4, item 7).

**Built, except the deletion page.** The repository holds the pages: the folder `www/` has a front page, the privacy notice and the charter as static files (made by `pnpm www:gen` from the latest published texts, word for word; a test turns red when the published text and a page differ, and when any new migration mentions the legal texts until someone has read it). **Built, and on staging only:** after the smoke test, `deploy.sh` copies the release's `www/` into the folder, and only when `APP_ENV` is `staging`, because the texts are the demo's, a draft that USJ has not approved: a production host is given none and answers 404 on every path until it has texts of its own. It first asks the database for the latest published privacy notice and charter, and copies nothing when a page shows an older version (a text published on the console after the pages were made), or when `www/` holds a file other than the four it lists or a link; it says which in the deploy's log, and a refused release rolls the previous pages back with the rest. The site sends a strict content policy (`default-src 'none'`, its own style sheet only). The pages follow the migrations, not the console: to change a text, put the new version in a migration (the same version and the same words as the console would publish), run `pnpm www:gen`, merge and deploy; until then the pages already live stay. The demo texts are published by their migration only while `app.env` is already set, so a host built from scratch has no pages until its texts are published again: `deploy.sh` republishes the first texts, privacy v2 and privacy v3 once `app.env` is set, and a later version it does not name leaves the pages out until its line is added or `pnpm demo:reset` publishes it; the deploy log says `not installed`. The account-deletion page has a frame outside `www/` and no wording: the student decides its text, and until then it is not served. The store listing's privacy link, the deletion link (Google Play) and the registration's branding links (chapter 05, item 10) all point at it, so **B43 must land before the stores or STI use those URLs.** The setting `SITE_URL` already points at `https://www.<domain>`.

When the pages arrive, the rules are the ones for the rest of the repository: a page is in the repository, reviewed, and shipped by a release; none is edited on the host. The pages hold no personal data and no script from a third party.

## The map files and the routing graph

They are not part of a release. They arrive over the same SSH deploy key, through two commands of `deploy.sh` that the key's forced command accepts, each with one tar on standard input:

- the request `mapdata tiles <yyyymmdd> <sha256 of the tar>` installs the map archive, fonts and sprites under the data folder's `tiles` folder;
- the request `mapdata graph <yyyymmdd> <sha256 of the tar>` installs the routing graph; if a release is deployed without the routing service it refuses with "deploy first (nothing was changed)", and on a host with no release yet it installs the graph and routing starts with the first deployment.

Both take the deployment lock (`another deploy is running` means wait and send again), check the environment file, and refuse before changing anything unless the tar is within the size limit, matches the digest, holds only the exact expected names (regular files; for the map files also their folders), and is complete. The same date with other bytes is refused: send a new date. The `map-data` workflow builds and sends the map files while the variable `STAGING_DEPLOY` is `on`; `route-data` builds the graph under the same variable and sends it only while `ROUTE_DATA_SEND` is also `on` (chapter 15). A host's owner sending by hand gives the request as **one quoted argument**, with the tar on standard input: `ssh deploy@<host> "mapdata tiles <yyyymmdd> <sha256>" < tiles.tar`, or as the administrator `sudo /opt/cousj/bin/deploy.sh "mapdata tiles <yyyymmdd> <sha256>" < tiles.tar` (the same for `graph`).

## Checks

- [ ] `https://console.<domain>` answers the console's page over HTTPS with the headers above (`curl -sSI` shows `content-security-policy` and `strict-transport-security`); `https://console.<domain>/config.js` answers with the host's public values and no secret.
- [ ] The deployment's log shows no console error, and `/opt/cousj/console-previous` exists after a later deployment.
- [ ] `deploy.sh console-rollback` was run once on staging and run again to go forward (UNVERIFIED until the DG rehearsal does it).
- [ ] The first administrator signs in and sees the pages their role allows (once the console's sign-in has landed); a signed-out visit is sent to `/login`.
- [ ] `app.staff_mfa_required` is unset (on), or STI's written confirmation is recorded in the go-live checklist next to the `off` value.
- [ ] `https://www.<domain>/` answers the front page, `/privacy/` and `/charter/` (staging; after B43), and `/delete-account` once the student has decided its text; the store listing and Microsoft's registration point to the final paths.
