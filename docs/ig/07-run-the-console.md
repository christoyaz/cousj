# 07 · Run the console

> Sources: design 06 §3 (stack), §4 (sign-in, MFA), §6.2 (the Caddy headers), §7.1 to §7.3 (environments, build, CI) and §9 (pages); the root `package.json` scripts `console:dev`, `console:build` and `e2e:console`; `apps/console/package.json`, `vite.config.ts`, `.env.example`, `public/config.js`, `src/router.tsx`, `src/config.ts`, `src/boot/PublicConfigGate.tsx`; `infra/caddy/console-local.Caddyfile` and `sites/console.caddy`; `tools/e2e-console.ts`; `supabase/seed/demo.json`; `supabase/config.toml`, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete). Updated Wed 23 Dec 2026 against `main`, with the sign-in pages.

**Draft status.** Written from the code and the scripts; `pnpm console:dev`, `pnpm console:build`, the console tests and `pnpm e2e:console` were then run on a Linux cloud machine on Wed 23 Dec 2026, with a headless Chromium ([the Linux transcript](transcript-linux-cloud-2026-12-23.md)). Statements that still depend on a run say UNVERIFIED; what the code does not do yet says NOT BUILT.

**What you can do with the console today, in one paragraph.** You can build it, start it, open it in a browser, see its shell, its environment badge and its pages, and sign in on the local stack with a demo staff account (section 7.5). The top bar shows the staff member's name and **Sign out**. The pages behind the shell are for signed-in staff: a signed-out visitor is sent to `/login`.

## 7.1 What the console is

The CoUSJ staff console is a web application for moderators and administrators (design 06 §1.1): reports, contests, users, sanctions, staff, rules and settings. It is React 19 with Vite, in `apps/console`. It never writes to a table directly: it calls the server's `admin_*` functions only, and keeps no token or personal data in browser storage (design 06 §2). Members never use it; the app (chapter 06) is their side.

The pages that exist in the code today are the shell (top bar, environment badge, a "Menu" button under 1024 px wide), the Overview at `/`, Reports (`/reports`, `/reports/:id`), Contests (`/contests`, `/contests/:id`), Users (`/users`, `/users/:id`), Sanctions (`/sanctions`), Unusual searching (`/search-flags`), the campus list and campus page (`/campuses`, `/campuses/:id`), the calendar (`/calendar`), Rules (`/rules`), Staff (`/staff`), Fuel and rates (`/pricing`, the cost-sharing page), Wallet (`/wallet`, the off switch of paid rides only), the audit log (`/audit`), App settings (`/settings`), Car review (`/car-reviews`) and Stats (`/stats`), the sign-in pages (`/login`, `/auth/callback`, `/mfa`, `/no-access`, outside the shell), and a "Page not found" for everything else (`apps/console/src/router.tsx`). The sidebar links each of these pages: Staff and roles, Fuel and rates, Wallet, Audit log and App settings for admins only, and Car review and Stats only while their feature (`vehicles`, `admin_stats`) is on (`components/Shell.tsx`). The top bar shows the staff member's name and Sign out. Places other than campus gates have their database calls (`admin_list_places`, `admin_upsert_place`, `admin_set_place_active`) but no screen, and of the wallet pages of design 06 only the off switch is written ([AG 08](../ag/08-extras-pages.md)).

**Publishing a legal text (administrators).** On **App settings**, under **Reference data**, **Legal texts** publishes a new version. Publishing a new charter or privacy notice makes **every member accept again, administrators included**: the console refuses you with `forbidden` until you have accepted the new text in the app. So publish only when you have the app at hand. The first charter and privacy notice of a new installation cannot go through this call, since nobody is onboarded before both exist. An approved text comes in as one forward migration per version that calls `private.publish_legal_document(null, kind, version, title, body, reason)`, the charter before the privacy notice; it reaches staging and production with the normal deploy. The repository is public: a text names an office or role address, never a person.

## 7.2 Before you start

- The backend runs (chapter 04) and has the demo data if you want staff accounts to exist (chapter 05).
- `pnpm install` has run (chapter 02). The console needs nothing else installed.
- The console needs **two public values** and one label from your local stack. They are written in plain text into the page, so they are never secrets (chapter 03, section 3.5):

| Name                            | Local value                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `VITE_API_URL`                  | the stack's API address, `http://127.0.0.1:54321`                                                                  |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the stack's publishable key (`sb_publishable_…`): `PUBLISHABLE_KEY`, not `ANON_KEY`, from `supabase status -o env` |
| `VITE_APP_ENV`                  | `local`                                                                                                            |

Put them in `apps/console/.env` (git ignores every `.env`; only the `.env.example` is committed), or in the shell you start Vite from. `VITE_IDP_END_SESSION_URLS` may stay empty locally: only sign-out uses it. A secret key, a legacy JWT or a plain-HTTP address on any label other than `local` is refused at start-up, and the error names the variable and never prints its value (`apps/console/src/config.ts`).

`apps/console/public/config.js` is an empty stub locally. On a host, `deploy.sh` replaces it with the host's public values, and those win over the build's (design 06 §7.2); that is the deployment guide's business, not yours.

## 7.3 Run it with the dev server

```text
pnpm console:dev
```

This starts Vite for `@cousj/console`. Vite's default port is 5173 and Vite picks the next free one when it is taken; the design lists `http://localhost:5173` for this mode (design 06 §7.1), and the terminal prints the address it really used. Open that address.

What to expect (from the code; signed out):

1. A blank page for a moment, then the sign-in page `/login`. The console reads `get_public_config()` from the stack **before** it draws anything (`PublicConfigGate`): it needs the stack to be up. While it waits, the only thing on the page is a status line for screen readers ("Loading the console"). It waits at most 10 seconds.
2. Once a staff member is signed in, the top bar says "CoUSJ Console" with an environment badge that reads "LOCAL".
3. Signed out, any address other than the sign-in pages goes to `/login`; signed in, one the router does not know shows "Page not found".

The dev server runs **without** the Content Security Policy (design 06 §7.1). It is for working on the pages, not for judging the console's security headers; section 7.4 does that.

## 7.4 Run it as staging serves it

```text
pnpm console:build
```

builds `dist/` in three steps (design 06 §7.2): `vite build`, then `inject-nonce.mjs` (which turns the `CSP_NONCE` placeholder into Caddy's per-request nonce), then `check-dist.mjs`, which fails the build if `dist/index.html` has an inline script or any file of `dist/` holds a secret key, a `service_role` word or a JWT. The built page is a **template for Caddy**: opening `dist/index.html` directly, or serving it with a plain file server, leaves the nonce placeholder (`{{placeholder "http.request.uuid"}}`) unrendered in the page.

The way the repository serves the built console is its own end-to-end test:

```text
pnpm e2e:console
```

(`pnpm e2e:console -- <Playwright arguments>` passes arguments on). The script (`tools/e2e-console.ts`):

1. reads **only** the API address and the publishable key from `supabase status -o env`, and refuses anything but a stack on this machine (`127.0.0.1` or `localhost`); it stops with "start the local stack first (pnpm dev:up)" when no stack answers;
2. runs `pnpm console:build` with those two values and `VITE_APP_ENV=local`;
3. starts Caddy in a Docker container named `cousj-console-e2e` (the image pinned by digest in `infra/compose/images.lock`, host networking, `dist/` mounted read-only) with the site block that staging uses (`infra/caddy/sites/console.caddy`), on **port 8088**, with `CSP_UPGRADE` empty so the page may call the plain-HTTP local API;
4. runs Playwright (`apps/console/e2e`) against `http://localhost:8088/`, and then removes the container, printing its log first when a test failed.

The spec files in `apps/console/e2e` (44 tests passed in the run of Wed 23 Dec 2026; the signed-out redirect, deep link and Sign out checks were added after it) include the response headers of design 06 §6.2 and the per-response nonce (`headers.spec.ts`); the shell (`shell.spec.ts`): it starts after `get_public_config()`, a signed-out visitor is sent to `/login`, a signed-in deep link shows "Page not found", Sign out returns to `/login`, the menu opens under 1024 px, the "service unavailable" screen with Retry, nothing in browser storage and no cookie; and the report decisions of demo scene DS-08 against a fake staff API (`moderation.spec.ts`), without a real sign-in (the real one is section 7.5). The helper `fixtures.ts` gives the specs an axe accessibility check and a listener for CSP violations. The pull-request runs use Chromium; `CONSOLE_E2E_BROWSERS` (a comma list of `chromium`, `firefox`, `webkit`) picks others, and the nightly run uses all three (design 09 §5.2).

Two things to know before you try it:

- **Playwright's browsers** are not installed by `pnpm install`. CI installs them with `pnpm --filter @cousj/console exec playwright install --with-deps <browsers>`; the repository has no local instruction beyond that line, so on your machine run the same command once, for example `pnpm --filter @cousj/console exec playwright install --with-deps chromium` (`--with-deps` installs system packages and needs the right to do so on Linux; the browser download itself is UNVERIFIED, since the cloud machine of the run of Wed 23 Dec 2026 already had it).
- **Host networking** is how the container reaches the stack on `127.0.0.1`. It is the Linux behaviour CI relies on; whether Docker Desktop on Windows gives the container the same view is UNVERIFIED.

No script keeps the Caddy-served console running for you to browse: the test removes it when it ends (NOT BUILT; a person who wants to click through the production headers needs a staging host, deployment guide chapter 07).

## 7.5 Signing in on the local stack

Design 06 §4 describes the flow: `/login` with one button ("Sign in with your USJ account"), the redirect through the identity provider (Keycloak locally), `/auth/callback`, then `admin_whoami()` decides between the console, `/no-access` and `/mfa`. The session lives in memory only (`consoleAuthStorage`); only the PKCE verifier uses `sessionStorage`, so reloading the page means signing in again.

1. Load the demo data: `pnpm demo:reset --target local` (chapter 05).
2. Sign in with one of the two **staff** accounts, both fictitious (`supabase/seed/demo.json`): `lina.fares@demo.usj.test`, a **moderator**, or `joseph.chahine@demo.usj.test`, an **administrator**. Their password in the local Keycloak realm is the one all demo personas share, `cousj-demo`, which works only against your own stack (`tools/keycloak/realm.ts`).
3. On `/mfa`, the first sign-in shows a QR code and a key. Add it to an authenticator app and type the 6-digit code. Later sign-ins ask only for the code. Staff calls need this second factor (design 06 §4.5); the local stack has TOTP on (`[auth.mfa.totp]` in `supabase/config.toml`).

The sign-in comes back only to `http://localhost:5173/auth/callback` (`pnpm console:dev`) and `http://localhost:8088/auth/callback` (the Caddy-served build), which `supabase/config.toml` lists. A stack that was already running must be restarted to read a changed `config.toml`.

The automated version of these steps is `pnpm e2e:console -- --config playwright.stack.config.ts`, after step 1: it signs in as the moderator with a computed code and checks the Overview's counts (`apps/console/e2e-stack`). It first removes the authenticator of the staff account it uses, so an app you added by hand for that account must be added again afterwards.

## 7.6 Check it

| Command                             | What it proves                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm console:build`                | the console compiles and the build assertions of design 06 §7.2 hold                                                                                             |
| `pnpm --filter @cousj/console test` | the unit and component tests (Vitest with coverage: the tests under `apps/console/src` and the build-script tests under `apps/console/scripts`); no stack needed |
| `pnpm e2e:console`                  | the built console behind Caddy, against your running stack (section 7.4)                                                                                         |

Chapter 08 lists all the test commands and what each needs.

## 7.7 When it does not work

| You see                                                       | Cause and fix                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A blank page that never fills in                              | A `VITE_*` value is missing or wrong: start-up throws `Invalid build-time configuration: <names>` and the page stays empty. Open the browser's developer console to read it (chapter 03, section 3.5). The error never prints a value. Design 06 §4.6 promises a full-page "Console configuration error"; that screen is NOT BUILT. |
| "Service unavailable" and a Retry button                      | `get_public_config()` did not answer within 10 seconds: the stack is down, or `VITE_API_URL` points elsewhere. `pnpm dev:doctor`, then `pnpm dev:up` (chapter 04).                                                                                                                                                                  |
| `e2e:console: start the local stack first (pnpm dev:up)`      | `supabase status` failed: no stack is running.                                                                                                                                                                                                                                                                                      |
| `e2e:console: the API is not the local stack on this machine` | The reported API address is not `127.0.0.1` or `localhost`. The harness refuses to build against any other stack.                                                                                                                                                                                                                   |
| Port 8088 or 5173 is taken                                    | Chapter 09, section 9.2.                                                                                                                                                                                                                                                                                                            |

More in chapter 09.
