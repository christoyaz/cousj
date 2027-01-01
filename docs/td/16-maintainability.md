# 16 · Maintainability

> Sources: design 09 §2, §6. Written at: B51 (core), B105 (complete). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Where things are

| Folder         | Content                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `apps/mobile`  | the Expo app; routes in `src/app`, screens in `src/features`                                            |
| `apps/console` | the staff web console (React, Vite)                                                                     |
| `packages/`    | shared code: `api-client`, `schemas`, `i18n`, `design-tokens`, `push`, `net`, `config`, `test-fixtures` |
| `supabase/`    | migrations, pgTAP tests, Edge Functions, local seed                                                     |
| `security/`    | permission matrices, licence exceptions, scanner configuration                                          |
| `infra/`       | compose files, Caddy, host scripts, timers                                                              |
| `tools/`       | checks, CI helpers, docs generators                                                                     |
| `docs/`        | design, guides, decisions                                                                               |

## Conventions

The short list; the full one is in [CONTRIBUTING.md](../../CONTRIBUTING.md) and design 09 §2 and §6.

- Every visible string is an i18n key in `packages/i18n/en.json`; `pnpm i18n:check` refuses a missing or unused key.
- Colours, type and spacing come from `packages/design-tokens`; layout uses logical styles (`marginStart`).
- No client writes a table. Every change of state is a database function that checks the caller.
- Server answers are parsed with `packages/schemas`, through `packages/api-client`.
- Commits follow Conventional Commits; merges are squash merges.

## Campuses: open, close, add

A campus is a row of `public.campuses`. The app reads the list from the server, so **no code change and no release is needed**.

| Task            | How                                                                                                                                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add             | `admin_upsert_campus` creates a **closed** campus: code, names, address, point inside Lebanon, optional outline ([`20261222200000_c07_admin_upsert_campus.sql`](../../supabase/migrations/20261222200000_c07_admin_upsert_campus.sql)) |
| Open or close   | the same function with `active`. Closing is refused for the last open campus and for a campus in use                                                                                                                                   |
| Gate places     | `admin_upsert_place` with kind `campus_gate`, within 1,000 m of the campus point; `admin_set_place_active` closes one ([`20261222250000_c07_admin_places.sql`](../../supabase/migrations/20261222250000_c07_admin_places.sql))         |
| Campus holidays | rows of `public.holidays` with the campus id. An admin changes them at `/calendar`                                                                                                                                                     |

Each function needs an admin with multi-factor sign-in and a reason, and writes an audit row. The console creates, edits, opens and closes campuses (`/campuses`); a campus's second tab manages its gates and pickup points (`GatesPanel.test.tsx`), and there is **no places page yet**. The nine campuses and the 2026-27 calendar are loaded by [`20261222160000_b23_reference_rows.sql`](../../supabase/migrations/20261222160000_b23_reference_rows.sql), which never overwrites an existing row. The faculty list arrives by [`20261223080000_b23_faculty_rows.sql`](../../supabase/migrations/20261223080000_b23_faculty_rows.sql) (`87-faculties-reference.test.sql`). No gate place is loaded, since none is confirmed.

A campus outside the map data's area would also need new tiles and a new routing graph.

## Add or change a setting

1. **Change a value:** console Rules or App settings ([chapter 12](12-settings-and-administration.md)).
2. **Add a key:** a new migration inserting into `public.app_settings` with its value, `value_schema`, visibility, `editable`, group, phase and description key; add the description string to `en.json`.
3. A rules key: check that its prefix is in `apps/console/src/pages/settings/groups.ts` and in `admin_list_settings`. A free JSON object needs a shape rule in `private.check_setting_rules`.
4. Read it with `private.setting(key)` and test the bounds in pgTAP.

## Add a notification

1. Add the event to `private.push_catalogue` (a new migration that replaces the function; the latest is [`20261225348900_b69_fuel_ingest.sql`](../../supabase/migrations/20261225348900_b69_fuel_ingest.sql)): push or inbox only, generic key, priority.
2. Call `private.emit(type, recipient, ctx, dedupe_key)` from the function that causes it. `ctx` is flat and holds no coordinate and no message text.
3. Add the inbox title in `apps/mobile/src/features/notifications/inbox-text.ts` and the strings in `en.json`. An unknown type shows as "Trip update".
4. A new lock-screen key goes in `PUSH_KEYS` of `supabase/functions/_shared/push-text.ts`. Lock-screen text stays generic.
5. Extend the pgTAP tests.

Then run `pnpm docs:gen`: it rewrites the [notification catalogue](../generated/notifications.md) from the push catalogue.

## Add a screen

**Mobile:**

1. Add the route file under `apps/mobile/src/app` following the route table of design 05 §3.2. It only re-exports a screen from `src/features`.
2. Write the screen and its tests in `src/features/<area>/` (never a test under `src/app`).
3. Give every control a role and a name, touch targets of at least 48 dp, strings in `en.json`, values from the tokens.
4. Update the route list in `apps/mobile/src/__tests__/router.test.tsx`.

**Console:** add `apps/console/src/pages/<name>/`, a lazy route in `router.tsx` and its navigation entry in the shell. A page reads and writes only through `admin_*` functions.

## Add a migration

1. Change `security/rls-matrix.yaml` and `security/rpc-matrix.yaml`, then `pnpm rls:gen`.
2. Write the pgTAP test and see it fail.
3. Add `supabase/migrations/<YYYYMMDDHHMMSS>_<step>_<slug>.sql`. Migrations are forward-only, expand then contract, and never edited after merge.
4. Add each new column to `docs/data-inventory.yaml`.
5. Run `pnpm db:reset`, `pnpm db:test`, `pnpm db:types`, `node tools/docs/erd.ts`, `pnpm docs:gen` (the generated RPC catalogue and data inventory).
6. `pnpm db:ready` renames the file after the newest version on main and lists what to regenerate.

A function is `SECURITY DEFINER` with `set search_path = ''`, schema-qualified names, a caller check, and explicit grants.

## First week for STI

| Day | Do                                                                                                       | Read                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | Install, start the local stack, run `pnpm verify:fast` and `pnpm db:test`                                | [IG](../ig/README.md), [chapter 01](01-overview.md), [chapter 02](02-architecture.md)                                       |
| 2   | Run the app and the console against the local stack; follow one ride from publish to arrival in the code | [chapter 05](05-domain-logic.md), [chapter 06](06-api.md), this chapter                                                     |
| 3   | Read the security model and the known limits; check the accounts to transfer                             | [SD](../sd/README.md), [chapter 17](17-limitations-and-roadmap.md), [accounts inventory](../handover/accounts-inventory.md) |
| 4   | Deploy to an empty test host; take a backup and restore it                                               | [DG](../dg/README.md) 02 to 06a and 09                                                                                      |
| 5   | Plan the Entra registration with USJ's directory team; take over the maintenance calendar                | [DG 05](../dg/05-identity.md), [DG 15](../dg/15-operations-and-maintenance.md), design 01 §8.4.1                            |

Replace, at hand-over: the identity provider, the domain and certificates, every secret, the backup destination, and the alert recipients. Before go-live follow the [go-live checklist](../dg/12-go-live-checklist.md).

The installation and deployment guides are drafts: they have not yet been proven by the stranger test (B107) or the rehearsal on a fresh VM (B108).
