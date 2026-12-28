# 12 · Settings and administration

> Sources: design 03 §1.6, design 06 §11; generated (the settings reference, 09 §9.3). Written at: B51 (core), B105 (complete). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## The settings registry

Tunable values live in one table, `public.app_settings` ([`20261018040000_b03b_settings_helpers.sql`](../../supabase/migrations/20261018040000_b03b_settings_helpers.sql)). Changing one is configuration: no new release of the app or the console.

| Column                                          | Meaning                                                                                                                                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `key`, `value`                                  | a dotted name and a JSON value                                                                                                                                                                                           |
| `value_schema`                                  | the type and bounds; a table constraint refuses a value that does not match                                                                                                                                              |
| `visibility`                                    | `public`, `member` or `staff` (default). Members read only `public` and `member` rows, by row-level security (`supabase/tests/database/01-settings-helpers.test.sql`, `supabase/tests/rls/public.app_settings.test.sql`) |
| `editable`                                      | whether the console may change it                                                                                                                                                                                        |
| `setting_group`, `phase`, `description_key`     | console grouping, the build phase, the i18n key of the description                                                                                                                                                       |
| `version`, `updated_by`, `reason`, `updated_at` | who last saved what, and why                                                                                                                                                                                             |

- Server code reads a value with `private.setting(key)`.
- Cross-key rules are checked on the rows themselves (for example, the publish lead must stay longer than the request cut-off, and a wallet product limit may not pass its legal ceiling).
- Where the value is a free JSON object (`eta.tod_factors`, `notify.quiet_hours`, `trip.local_time_window`, `trip.pin_distance_km`), a shape rule applies ([`20261221240000_b45_settings_history_rules.sql`](../../supabase/migrations/20261221240000_b45_settings_history_rules.sql)).
- When the database setting `app.env` is `production`, the save refuses the Keycloak provider, the demo profile and an empty support e-mail (same migration).

## Groups

The migrations insert 126 keys. Counted on 26 Dec 2026 by reading the `insert into public.app_settings` statements of `supabase/migrations/`.

| Prefix (keys)                                                                                                     | Covers                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `features` (12), `limits` (17), `wallet` (11), `trip` (10)                                                        | feature flags; daily and per-minute limits; test wallet values (the wallet is partly built and off); trip timing and distance |
| `request` (6), `match` (6), `route` (6), `invite` (4), `pin` (3)                                                  | requests, search and matching, routing, invitations, passenger pins                                                           |
| `chat` (5), `cancel` (5), `moderation` (5), `noshow` (2), `contest` (1), `late` (4), `arrival` (4), `release` (2) | the ride rules                                                                                                                |
| `series` (2), `notify` (2), `eta` (2), `reliability` (1), `ratings` (3), `visibility` (2)                         | repeating trips, notifications, ETA model, other                                                                              |
| `app` (3), `map` (4), `auth` (1), `profile` (1), `support` (1), `urgence` (1)                                     | app version and maintenance, tile URLs, sign-in provider, timing profile, support contact                                     |

Defaults and their meanings are listed in [design 03 §1.6](../design/03-domain-logic.md). A generated settings reference (design 09 §9.3) is **not built yet**: there is no `tools/docs/settings.ts`, and the [configuration reference](../generated/config-reference.md) does not list the settings' defaults.

TODO(docs): link the generated settings reference once its generator exists (B105).

## Changing a setting

`admin_update_settings(p_changes, p_reason)` ([`20261221200000_b45_settings_rpcs.sql`](../../supabase/migrations/20261221200000_b45_settings_rpcs.sql), tests `supabase/tests/database/70-admin-settings.test.sql` and `71-settings-history-rules.test.sql`):

- admin only, with multi-factor sign-in; an `auth.*` or `wallet.*` key also needs a recent step-up sign-in;
- one reason of 10 to 500 characters for the whole save;
- each change names the version it read, so two admins cannot overwrite each other;
- all changes are saved or none; each key gets a new version and one `settings.update` audit row with the old and new value.

`admin_list_settings` reads the registry (a moderator sees the rules groups only). `admin_settings_history` returns the saved versions of one key, without who saved them.

## In the console

| Page         | Route       | Who                          | Content                                                                                                                                               |
| ------------ | ----------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules        | `/rules`    | admin edits, moderator reads | cancellation, no-show, late-arrival, contest, request, invitation and matching rules ([`groups.ts`](../../apps/console/src/pages/settings/groups.ts)) |
| App settings | `/settings` | admin only                   | everything else                                                                                                                                       |

Other administration pages built today: overview, reports, contests, members and their sanctions, staff roles, campuses ([`router.tsx`](../../apps/console/src/router.tsx)). The console's sign-in, route guard and Sign out are built; a sign-in runs on a local stack and in CI, on no host yet (step B19, `apps/console/e2e-stack/`): see [chapter 07](07-identity-and-access.md#console-sign-in).

On both settings pages, typed values survive another admin's save of another setting, a save is not asked for twice and each field shows its bounds (`SettingsFaults.test.tsx`).

Admins create, edit, open and close campuses at `/campuses` (`CampusDetailPage.test.tsx`). A campus's second tab manages its gates and pickup points (`GatesPanel.test.tsx`). Admins add or change faculties and publish legal document versions in the reference data section of `/settings` (`ReferenceData.test.tsx`, `80-admin-reference-data.test.sql`); publishing a new charter or privacy notice makes every member, admins included, accept again. Not built yet in the console: places (the database functions exist, step C07), and a jobs page. The audit log page is at `/audit` (B20), and the calendar of holidays and closures at `/calendar` (B44).

## Settings that are not in the registry

Host configuration (domain, keys, identity provider addresses, backup destination) is in environment files. Their names and comments are in the [configuration reference](../generated/config-reference.md); values are never in the repository. Database settings such as `app.env` and the sign-in allow-lists are set by `infra/scripts/deploy.sh`.
