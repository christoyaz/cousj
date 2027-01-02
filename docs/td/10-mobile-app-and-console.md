# 10 · The mobile app and the console

> Sources: design 05, design 06. Written at: B51 (core), B105 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Mobile app

Expo SDK 57 with development builds, React Native and expo-router, English only with every string an i18n key (`packages/i18n/en.json`). No over-the-air updates. Android is the main target. iOS runs only on cloud simulators ([ADR 0003](../adr/0003-ios-simulator-lane.md)).

| Folder (`apps/mobile/src/`) | Content                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`                      | routes only; each file re-exports a screen                                                                                                                                                                                                                                                                                                                                                                            |
| `features/<area>/`          | screens, components and data hooks: auth, boot, campuses, chat, connection, find, gallery (a development screen of the components), help, home, legal, live, notifications, onboarding, pin, privacy, profile, publish, requests, restricted, safety, settings, shell, trip, trips; and, for the extras, cost-share, emergency, impact, offline-card, ratings, vehicles and wallet, each behind its `features.*` flag |
| `map/`                      | the map components and layers                                                                                                                                                                                                                                                                                                                                                                                         |
| `ui/`, `theme/`             | primitives; colours and type come from `packages/design-tokens`                                                                                                                                                                                                                                                                                                                                                       |
| `lib/`                      | the Supabase client, secure storage, push, links, time                                                                                                                                                                                                                                                                                                                                                                |

Data goes through `@cousj/api-client` and is parsed with `@cousj/schemas`. Design 05 §7 plans TanStack Query; **the app does not use it**: each feature has its own hooks. (The console does.)

### Screens

| Group            | Routes                                                                                                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry            | welcome, auth callback, about-you, charter, restricted, update required                                                                                                                              |
| Tabs             | home, trips, requests, chats, profile                                                                                                                                                                |
| Publish and find | pin picker, publish (index, seats, review, done), find, results                                                                                                                                      |
| Trip             | trip, edit, passengers, trip day, navigate, request                                                                                                                                                  |
| Other            | person, chat, notifications, block, report, driver attestation                                                                                                                                       |
| Account          | profile edit, blocked members, privacy (hub, what we keep, consents, export, delete account), My cars and Your impact (both behind flags), deletion scheduled, goodbye, settings, about, help, legal |

The route table of design 05 §3.2 is the plan; `apps/mobile/src/app/` is what exists. The ratings screens are built (M48, M49) but their flag is off; screens for the other extras are described in [11](11-extras.md).

### Start and offline behaviour

The boot state machine (`features/boot/boot-machine.ts`) chooses signed out, unreachable, update required (`app.min_version` or `app.maintenance`), restricted, onboarding or the app.

- A cold start offline with a session enters the app from a small cache of the account state (`account-cache.ts`).
- There is no saved data cache: screens show what they loaded while open.
- The app knows when the server cannot be reached: a request got no answer, and a health check 3 s later got none either (`lib/connection.ts`, `connection.test.ts`, `connection-session.test.ts`). While it is offline, a strip (`features/connection/OfflineNotice.tsx`, `offline-screens.test.tsx`) shows on Home, Trips, Requests, Chats, a chat, Profile, search and its results, Find passengers, a request, the notifications list and the trip-day screens, with the time of the last answer from the server where the screen has loaded data. Several server actions are greyed while offline, with a reason line (`features/connection/OfflineReason.tsx`). Not built yet: the strip on the driver's trip page and Edit trip, reading a screen again when the network returns, and greying every server action (step B47).
- A chat message that could not be sent waits and is retried with the same id while the screen is open. It is lost if the screen closes.
- On the trip day, the arrival taps (Arrived, I've arrived, Absent, Driver didn't come) that get no answer wait in memory and are sent when the network is back, retried every 10 s (`features/trip/tap-queue.ts`, `useTripDayActions.test.tsx`). The queue is not kept when the app closes.
- Publishing, requests, accepts, cancellations, reports and blocks are never queued.
- The durable offline trip card belongs to extra X7: it is built and switched off ([chapter 11](11-extras.md)). The durable queue is not built.

### Device data and permissions

On the phone: the encrypted session, the account-state cache, the chosen navigation app and a few hint counters. Android backup is off (`apps/mobile/app.config.ts`; no test checks it). Location is foreground only; a trip's live sharing runs as a foreground task ([ADR 0019](../adr/0019-live-location-task.md); background modes are refused by `native-guard.test.ts`). Notifications are asked for on the device and the token is registered with `register_push_token`.

### Build profiles

`development`, `e2e`, `staging`, `production` (`apps/mobile/eas.json`, `app.config.ts`). The production identifier belongs to USJ and is built only under USJ's store accounts.

### Performance budget

Design 05 §16 sets the targets, measured on release builds. **No device measurement is recorded yet** (step B101); the bundle sizes are in `docs/perf/baseline.md`.

| Metric             | Target                                     |
| ------------------ | ------------------------------------------ |
| Cold start to Home | 2.5 s median, 3.5 s at the 90th percentile |
| Search to results  | 1.5 s at the 95th percentile on 4G         |
| Chat round trip    | 2 s at the 95th percentile                 |
| Live car delay     | 3 s at the 95th percentile                 |
| JavaScript bundle  | 6 MB                                       |
| Android download   | 35 MB                                      |
| Trip-day memory    | 300 MB                                     |

CI builds the Android bundle (`pnpm mobile:bundle` in `.github/workflows/pr-checks.yml`); `tools/checks/bundle-budget.ts` then compares its size with the baseline (`docs/perf/baseline.md`). The JavaScript target is **missed**: the check only warns above 6 MB. Decided by the student on Thu 24 Dec 2026: the limit stays as a warning and is reported as missed, and no feature is removed for it.

Tests: component tests with React Native Testing Library, and Maestro flows in `e2e/maestro/` run by `pnpm e2e:android` on a phone or emulator. The workflow `android-e2e.yml` runs them on an emulator against a local stack, started by hand or called by another workflow, without map tiles or a routing graph; every flow tagged core passed on 27 and 31 Dec 2026 ([chapter 13](13-quality-and-testing.md)); the whole set has not. The iOS lane is a simulator lane ([ADR 0003](../adr/0003-ios-simulator-lane.md)): on 28 Dec 2026 each of four signed-in flows passed, never all in one run ([issue 74](https://github.com/christoyaz/cousj/issues/74)).

## Console

A static single-page app (`apps/console/`): React, Vite, react-router, TanStack Query, one lazy chunk per page. It reads and writes only through `admin_*` functions and public reads; it never writes a table. It is built on the host from the same commit and served by Caddy on its own origin with security headers ([ADR 0023](../adr/0023-console-build-on-host.md), `infra/caddy/`, `console-site.test.ts`, `caddyfile.test.ts`). No member coordinate is shown (`apps/console/e2e/moderation.spec.ts` and `contests.spec.ts`, against a stand-in API).

| Route                                         | Page                                                                                                                                                                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                           | overview counts, refreshed while the tab is visible                                                                                                                                                                                                 |
| `/reports`, `/reports/:id`                    | report queue and decision                                                                                                                                                                                                                           |
| `/contests`, `/contests/:id`                  | contests of no-shows and late arrivals                                                                                                                                                                                                              |
| `/sanctions`                                  | warn, suspend, ban, lift                                                                                                                                                                                                                            |
| `/search-flags`                               | members who searched unusually often                                                                                                                                                                                                                |
| `/users`, `/users/:id`                        | member search and history                                                                                                                                                                                                                           |
| `/audit`                                      | the audit trail, filtered (admin)                                                                                                                                                                                                                   |
| `/staff`                                      | roles (admin)                                                                                                                                                                                                                                       |
| `/settings`, `/rules`                         | app settings and flags, with history                                                                                                                                                                                                                |
| `/campuses`, `/campuses/:id`, `/campuses/new` | Campus list with counts; an admin creates, edits, opens and closes a campus, a moderator only reads; a second tab on a campus lists its gates and pickup points, which an admin adds, edits, closes and opens with a reason (`GatesPanel.test.tsx`) |
| `/calendar`                                   | Holidays and campus closures of the academic year; an admin adds, edits and deletes dates, a moderator only reads                                                                                                                                   |
| `/car-reviews`                                | cars waiting for a category decision (extra X1, `features.vehicles`)                                                                                                                                                                                |
| `/pricing`                                    | fuel and electricity prices, exchange rate and cost-sharing rules (extra X3)                                                                                                                                                                        |
| `/wallet`                                     | whether paid rides are on, and turning them off (extra X6, TEST MODE)                                                                                                                                                                               |
| `/stats`                                      | counts for a period and a campus (comfort X7, `features.admin_stats`)                                                                                                                                                                               |

`/login`, `/auth/callback`, `/no-access` and `/mfa` sit outside the shell ([chapter 07](07-identity-and-access.md#console-sign-in)).

The shell pages are behind a route guard, with Sign out in the top bar and session timers ([chapter 07](07-identity-and-access.md#console-sign-in)). A page that fails to load shows a Reload button inside the shell (`router.chunk.test.tsx`), each page names itself in the window title and a sidebar count that failed to load is marked unknown (`Shell.test.tsx`). The settings pages keep typed values when another admin saves a different setting and show a failed role read as an error (`SettingsFaults.test.tsx`). Not built yet: the test-mode banner in the shell; the places page (step B44: the `admin_*` calls for places exist). See [chapter 07](07-identity-and-access.md).

Tests: Vitest component tests, and Playwright with axe against a fake staff API (`apps/console/e2e/`), run in CI.
