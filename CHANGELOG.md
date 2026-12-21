# Changelog

All notable changes to CoUSJ are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow the gate tags (design 09 §7).

## [Unreleased]

### Added

- The landing checks (B02a, process): `/land` now refuses any pull request without an `Author:` line and an
  owner `Critique:` line by the other model that says clean on the exact head SHA, and a security-critical one
  without its Round 2 and `/security-review` lines; `docs:check` refuses a pull request or a merge on its
  branch that drops a row of the decisions log, AI-USAGE, the changelog or the step status (#247, #258).
- B34: every event of the notification catalogue has an inbox title of its own (no more "Trip update" for a
  row without a name), with the trip on the second line, and the T−15 and drivers' reminders.
- B30: the typed search reads (`searchTrips`, `getMyRecentCampuses`, parsed by `@cousj/schemas`; the row reads
  `route` today and `route_parts` after B33 part 2d) and the find feature's search and recent-campus hooks.
- B18b part 2: the console's shadcn/ui base (button, dialog, sheet, fields), the shared `ReasonDialog`,
  `DetailSheet`, `Toaster` and `MoneyText`, and the start-up read of `get_public_config()`; the R-1 bundle
  check refuses real-shaped secret keys (ADR 0018).
- B16a part 1: the staging stack: the upstream Supabase compose vendored unedited with our override (every
  image pinned by digest, ports on 127.0.0.1 but Caddy's 80 and 443), the Caddy edge with per-IP rate limits
  and filtered logs, the host scripts (`deploy.sh` with its rollback, `preflight.sh`, `smoke.sh`,
  `host-audit.sh`, `dns-update.sh`, `gen-secrets.sh`), the `compose-guard` check, ADR 0017 and the host
  runbook.
- B27: `list_places` (the pin picker's Common spots for one campus) and `get_my_recent_pins` (up to 3 of the
  member's own recent points), with their matrix rows and tests.
- B02a: `tools/checks/migrations-order.ts`, a check that migration versions are unique and only grow (a duplicate or
  an older new file fails in `static`, `pnpm verify`, `pnpm verify:fast` and the pre-push hook).
- B30: `get_home()`, Home's read (05 M11): the caller's first name, the next occurrence within 7 days (My trips'
  row: a trip driven or a seat held, ahead or under way) and the counts of requests and invites to answer and
  unseen trip edits, none across a block. Contests and ratings join with B38 and X4.
- The cloud merge path: `land.yml` squash-merges a pull request on the owner's `/land <head SHA>` comment,
  once `tools/ci/land.ts` has checked every merge guard on that exact head commit.
- B02a: a lighter local pre-push (docs-only and package-only pushes check less; CI stays the full gate), capped
  local Jest workers, and safe auto-merge for non-critical PRs.
- B01a: the repository rails: the pnpm workspace with the release-age and build-script policies,
  shared TypeScript, ESLint and Prettier configs, the Git hooks (secrets and personal data, commit
  messages, no push to `main` or tags), the Claude Code deny rules, the licence and policy files, the
  pull request and step issue templates, the `.env.example` files with `env:check` and
  `profile-guard`, and the folder skeleton.
- B01b: the docs: the concept and design records with the design sources; the docs skeleton (the
  bilingual « Guide de lecture » index, the TD, IG, DG, UG, AG and SD chapter stubs, the FS card
  template, the runbook index, the handover pack, `CONTRIBUTING.md`, the decisions and AI-usage
  logs); `docs/rcm.yaml` with the 101 brief rows and the 14 addendum rows; `docs/features.yaml` with
  the cards FS-01 … FS-32; the generators `docs:gen` (`docs/steps.md`, the FS cards, the
  configuration reference) and the checks `docs:check` (rcm-check, fs-coverage, generated-docs
  drift) and `rcm-check`; `docs:pdf` with pandoc in a pinned container; the USJ trademark line in
  `NOTICE`.
- B02a: the CI merge gate: `pr-checks.yml` (`static`, `unit`, a placeholder `db` and the required
  aggregator `ci-ok`; drafts run nothing), the `security-critical` labeler, the PR-title and
  no-skipped-tests checks, gitleaks on every PR's commits, actionlint and zizmor, and
  `tools/ci/fetch-tool.ts` installing the CI tools from `tools/ci/versions.json` with a SHA-256 check.
- B02b: the scanners: Semgrep (the official image by digest, blocking high-severity findings), osv-scanner
  and `pnpm audit` on every PR; Dependabot for npm and GitHub Actions; the `nightly.yml` and
  `weekly.yml` skeletons; ADR 0004 (`pnpm sbom`); pnpm's `trustPolicy: no-downgrade`.
- B02c: the licence check (`pnpm licences`: OSI-approved licences from a pinned SPDX list, the four
  data, style and font licences for review, no GPL family in the app or the console,
  `security/licence-exceptions.yaml`) and the 90 % coverage floor of `tools/` with
  `@vitest/coverage-v8`.
- B03a: the local backend: the Supabase CLI stack (`pnpm dev:up`, `dev:down`, `db:reset`), the
  baseline migration's platform part (schemas `private` and `svc`, the DM-3 revokes, the four
  extensions), the sidecar compose with placeholders, `infra/compose/images.lock`, the real `db` job
  (pgTAP, `db:lint`, splinter), and the `stack-parity` and SQL-conventions checks.
- B03b: the database building blocks: the check helpers of 02 §1.4, the trigger helpers, the
  status-transition guard, the P1 enums, `app_settings` with its value validation and public rows,
  and `get_public_config()`, the only function `anon` may execute; `docs/data-inventory.yaml`.
- B03c: the audit trail: `private.audit_log`, append-only and hash-chained (with a diff check that
  refuses personal data), `private.audit()`, `private.verify_audit_chain()` and `private.job_runs`.
- B04a: the i18n and lint rails: `@cousj/i18n` (the flat English catalogue, the banned words of 07
  §8.3, the pseudo-locale and the `tk()` key marker); `pnpm i18n:check` (every key the apps use is in
  the catalogue and every catalogue key is used; key names; banned words); the app's ESLint rules
  (no literal text in JSX or visible props, no physical direction styles, no `console`, Supabase only
  through the API client).
- B04b: the app: an Expo SDK 57 app with Expo Router (routes in `src/app`), the About stub (version,
  build, commit, environment), the i18n set-up, `env.ts`, `app.config.ts` and `eas.json` for the four
  profiles; the cleartext plugin (the development build's LAN exception, strict transport security everywhere
  else) and `cleartext-guard`; Jest and React Native Testing Library; the app's type-checked and React hooks
  lint rules; the Android bundle check in CI; ADR 0005. Two advisories fixed (`uuid`, `decode-uri-component`),
  three with no fix accepted until 2026-11-17.
- B04c: `native-guard` (it runs `expo prebuild` for staging and production and checks the generated
  release manifests, network security files, `Info.plist` and privacy manifest); the iOS privacy manifest
  and the export-compliance answer (ADR 0006); the U3 app icon in every form and build look, and the
  splash with USJ's French colour logo, generated from SVG redraws by `pnpm brand:build` with a drift test.
- B00: the UD-READY handover (S0-160): the screen exports and `screen-map.md`, the English copy draft, the
  demo script v0, the accessibility checklist and annotations, the hallway test kit with the clickable
  prototype's link, and the design-doc amendments these rely on.
- B07: the Keycloak realm `usj-dev` (01 §8.2), generated by `pnpm realm:gen` from
  `packages/test-fixtures/personas.json` (the 40 fictitious members and four edge personas the sign-in
  hooks must refuse); Keycloak 26.8.1 in the dev compose; `claims.schema.json`, the identity claims
  contract; the live claim test `pnpm idp:test`, which signs every persona in through `cousj-supabase`, and
  the CI job `idp`.
- B04d: the development and staging builds on the API 34 emulator, side by side; `native-guard` checks the Gradle-merged release manifest (the app now
  blocks Google Play's install-referrer permission); Maestro's `launch` flow on API 34 and API 36 (ADR
  0007); `pnpm android:device`, `pnpm e2e:android`; `docs/devices.md`.
- B04d: the development build on the borrowed phone, with its clip listed in the new `evidence/index.md`.
- B04d: the vendored skills (S0-144): `expo-router` from expo/skills and `react-native-testing` from
  callstack/react-native-testing-library in `.claude/skills`, the upstream text at a pinned commit with each
  MIT `LICENSE`, pinned file by file by `tools/checks/vendored-skills.test.ts`; CLAUDE.md's Expo overrides
  add the skill's feedback command (denied in `.claude/settings.json` too) and point file names to 09 §2.4.
- B05a: the token package `@cousj/design-tokens` (07 §3.1): `pnpm tokens:build` writes the committed
  `dist/` from `tokens.json` (`tokens.ts` for the app, `tokens.css` for the console, `map-colors.json` for
  the map style), `pnpm tokens:check` fails when `dist/` differs from a fresh build or holds another
  file (in `verify`, `verify:fast` and the `static` job), and `pnpm tokens:test` runs the contrast check
  (97 pairs, the 33 MD3 keys, the 5 elevation tones) as a tested function. `color.map.baseHighContrast`,
  deprecated since tokens v1.5, is removed; no token value changes.
- B08a: the sign-in plumbing (B08 split, S0-165): GoTrue's built-in `keycloak` provider on the local realm `usj-dev`, scopes `openid profile email` only, e-mail, phone and anonymous sign-up refused; the app's Supabase client (PKCE with S256, through the new `@cousj/api-client`), LargeSecureStore (expo-crypto AES-GCM, the key in SecureStore) dropping the provider tokens (T-AUTH-UNIT-02), the boot state machine and the `get_public_config()` reader; the PKCE sign-in and sign-up refusal tests in the CI `idp` job (ADR 0008).
- B09: the auth hooks, identity links and roles (08 §5.5, 02 §6.1): `faculties`, `profiles`, `profile_private`,
  `private.identity_links`, `private.session_sso` and `user_roles` with RLS and column grants; the Before User Created
  hook (B1 to B9, B8 with B40) and the Custom Access Token hook (C1 to C7, the first-login provisioning) on in
  `supabase/config.toml`; `private.has_role`, the self-only ride context, `private.assert_recent_sso`,
  `private.subject_hash`; `admin_grant_role` and `admin_revoke_role` (admin, step-up, reason, audited, last-admin
  guard); `private.bootstrap_admin` and `infra/scripts/bootstrap-admin.sh --tid --oid`; the local allow-lists
  (`tools/keycloak/auth-gucs.ts`). The four edge personas are now refused at sign-in.
- B10: the persona matrix harness (08 §7, 02 §12): the persona fixtures `supabase/tests/fixtures/personas.sql`
  and the `tests` helpers (installed only inside a test transaction); `pnpm rls:gen` (`security/rls-gen.ts`), which
  writes `supabase/tests/rls/` and `supabase/tests/rpc/` from the two matrices, with `--check`; the coverage check
  `security/matrix-coverage.ts`, `tools/checks/rpc-coverage.ts`, `security/config-check.ts` (schema `tests` never
  reaches a deployed database) and the canary (`tools/security/canary.ts`, its CI job). The matrices gain the B03
  tables and the two unlisted `profiles` columns. The student's decisions: service_role may no longer execute
  `get_public_config`, `admin_grant_role` and `admin_revoke_role` (migration `b10_revoke_service_role_admin`);
  every RPC row names the exact `others` code unlisted personas get; one guard per selector that its predicate
  matches a fixture row; the structure file checks schema `wallet` too. The pass 2 review: service_role no longer
  gets EXECUTE by default on new `public` and `private` functions; the matrix validators refuse an `empty` list
  that covers every allowed persona and an RPC `call` that is not one call of its own function; the overload scan
  compares argument lists as Postgres identities (no OUT arguments, canonical type names).
- B11a (part a of B11, issue #87): the tables `attestations`, `consents` (append-only), `legal_documents`,
  `blocks` (with `private.block_set`, `private.is_blocked_between` and `private.rls_block_set`), `campuses` and
  `places` (02 §6.1, §6.2, §6.7.1), with `faculties.campus_id` and `profiles.home_campus_id` (not granted); the 9
  campus reference rows in `supabase/seed.sql` from `campuses.json` (all active, OSM outlines for CSM, CST, CSH,
  CIS and CLS); their matrix rows and generated pgTAP, persona fixture rows, `data-inventory.yaml` rows, and
  T-GRANT-1 (tables, sequences, functions and schemas), T-GRANT-3, T-FN-1 and T-SEC-1..3 as catalogue tests
  (T-SEC-4 with B24's client RPCs); clean-text CHECKs on every free-text column, `campuses.name`, `address` and
  `places.locality` included (02 §1.2); NOTICE names the seed's OpenStreetMap outlines and points (ODbL 1.0).
- B11b (part b of B11, issue #87): `private.idempotency_keys` and `private.rate_limit_counters` (02 §6.13,
  system only); the 03 §1 helpers `assert_active_member`, `assert_not_deleted`, `assert_driver`, `idem_begin`,
  `idem_finish`, `emit` (a stub until B13), `setting`, `feature`, `lock_key` and `rl_hit` (08 §14), owner only;
  the 81 rows of 03 §1.6 in `app_settings` with 02 §6.11.8's visibility (every `features.*` false and
  read-only, no `campus.multi_enabled`); the settings registry's cross-key rules as a deferred constraint
  trigger (`trip.publish_min_lead` above `request.expiry_before_departure` outside the demo profile, the
  product wallet ceilings at or below the legal ones; fail-closed on an unreadable operand, deletes and renames
  checked, truncate refused, READ COMMITTED only, SECURITY DEFINER and serialised on one settings advisory
  lock); `rl_hit` counts each window of an action apart (`<action>@<window seconds>`); matrix rows, generated
  pgTAP, fixture and inventory rows. 02 and 08 amended: a rate-limit counter is purged 48 h after its window
  ends.
- B11c (part c of B11, issue #87): the inventory check `security/inventory-check.ts` (02 §11, 08 T-INV-01):
  every column of the tables in `public`, `private`, `svc` and `wallet` has one `docs/data-inventory.yaml`
  entry and every entry names a column, a P, L, S or F column names its retention job, a column granted to
  `authenticated` is not marked visible to the system only, and every entry has 02 §11's fields; the ERD
  `docs/generated/erd.md` from `tools/docs/erd.ts` (Mermaid `erDiagram`); `pnpm db:types` writing
  `packages/api-client/src/database.types.ts` (exported as `Database` and `Json`); the `db` job and `pnpm verify`
  run the three with their drift checks after pgTAP. The boot runner is left to B24 with `get_my_account_state`.
- B12 (issue #93): Realtime plumbing. The policy `realtime_select` on `realtime.messages` with its `user:<uid>`
  branch and `private.broadcast` (ids and states only, a list of keys per event: `notification.created`
  `{notification_id}`, `account.changed` `{status}` as an `account_status` and nothing else, so no number rides
  on it; no coordinate) (02 §7.2, 03 §1.7, 08 §6.8); the tenant settings of 01 §12 in
  `infra/realtime/tenant.json`, applied to the local tenant by `tools/realtime/tenant.ts` (`pnpm dev:up`);
  `@cousj/api-client` pins the Realtime protocol `vsn=1.0.0` (text frames only) and hands each refreshed token
  to the socket (PLAN F14); the matrix's `topics` and the coverage check of topic prefixes; `pnpm int:test`, the
  live topic harness (PT-RT-01 user part, public and anonymous joins refused, a token refresh, latency p50/p95),
  in the `db` job and `pnpm verify`.
- B13a (issue #95): the push rail's database part. `notifications` (the in-app inbox, the source of truth),
  `private.notification_outbox` and `push_tokens` (02 §6.6); `private.emit` (03 §1.7; DL-17's operation key is B36's): the inbox row with its
  `notification.created` broadcast, and for a push event of a member with a token one outbox row with the
  generic `push.*` key, one per dedupe key, never to the actor or to a member who blocked the actor, low events
  held for quiet hours (03 §1.7, §3.20); `register_push_token` (10 new tokens a day) and `unregister_push_token`
  (03 §4.1); `svc.outbox_claim` (SKIP LOCKED), `svc.outbox_mark` (once per claim, by its attempt; back-off 2^attempts minutes,
  dead at 6), `svc.push_receipts_due` and `svc.prune_push_token`; the pg_net wake of the Edge Functions with a
  signed timestamp instead of the secret; the pg_cron jobs `outbox-sweep` and `push-receipts`. B13 is split in
  three (B13b the functions and the fake Expo Push server, B13c the credentials and the phone).
- B13b (issue #95): the push rail's Edge Functions. `notify-dispatch` claims through `svc.outbox_claim`,
  sends one generic `push.*` text per token (never a name, a place or a message text) in requests of at most
  100 messages, 6 at once, marks each row under its claim's attempt and prunes `DeviceNotRegistered` tokens; a request refused
  with a 400 or 413 is split in halves, and a token refused alone twice while Expo took another message of
  that request is pruned too;
  `push-receipts` prunes the tokens whose receipts say so. Both accept only the signed `x-internal-auth`
  header of their own name, 60 s at most after its stamp. `packages/push`: the `PushProvider`,
  `ExpoPushProvider` (the configured `EXPO_PUSH_URL` only), `FakePushProvider` and the fake Expo Push
  server. `svc` exposed to PostgREST for the server key only; the `push.*` texts in `packages/i18n`;
  `pnpm functions:test` (`deno check`, `deno lint`, `deno test`) with Deno 2.1.4 pinned by SHA-256 (zip
  support in `fetch-tool`), in the `db` job and `verify`; the end-to-end suite against the fake server (50
  retried sends, 0 duplicates; p95 about 1 s); lint rule (4), no server-only code in the apps.
- B18 (part 1, S0-166): the console scaffold `apps/console` (06 §3): React 19, Vite 8 and React Router's
  data router, Tailwind CSS v4 on the `@cousj/design-tokens` variables and self-hosted Inter, the shell
  (product name, environment badge, sidebar, content), the zod-checked `VITE_*` values, the style-nonce
  pipeline and the dist assertions in `pnpm console:build` (in `verify` and the `unit` job), and the
  console lint rules (06 R-2, R-5, R-6); dependencies in ADR 0009.
- B05b, the theme and the text roles (part 1 of 5): the Paper theme `cousjTheme` from the tokens (no
  letter spacing on iOS) and `AppThemeProvider` at the root layout (Paper's animations off under reduced
  motion, Expo Router's navigation theme from it); `AppText` with the 13 text roles, `AppIcon` on the
  semantic icon map `packages/design-tokens/icons.ts`, and `IconTile`; lint rails that keep
  react-native-paper, the icon set and colour literals inside `src/ui` and `src/theme`; a 60 % line floor
  for them. React Native Paper 5.15.3 (pinned exactly) and `@expo/vector-icons` 15.1.1 (ADR 0010).
- B05b, the action and input primitives (part 3 of 5): `AppButton` (five variants, md 48 and lg 56, a
  label that wraps, loading that keeps it, a focus ring), `AppIconButton`, `ActionBar` (the white slab, on
  the forms too), `AppTextField`, `NoteField`, `SeatStepper`, `ToggleChip`, `AttestationItem` and
  `RouteCard`, each tested by role and name with a 48 dp check (`src/test/touch-target.ts`).
- B05b, the display and list primitives (part 4 of 5): `Card` (white, radius 16, one button with one
  name), `ListRow` (56 / 72 dp, named by its text), `Avatar` (initials, 32 / 40 / 64, decorative),
  `CountBadge` (red or the card's navy tint, "9+" at most), `VerifiedBadge` (inline and card; nothing at
  all when not earned), `StatusChip` (an icon and a word in the state's ink, no pill) and `TripRow` (a
  card per trip, its state in a footer, one composed name); `IconTile` gains the 44 dp row size. With the
  student's decisions (Thu 12 Nov 2026): tokens v1.12 (`size.iconTileRow`, `size.countBadge`), the card
  badge's words ("3 requests"), the status word in `sectionTitle`'s style, titles and places on two lines.
- B02a (audit of Mon 23 Nov 2026, M8): `tools/checks/migrations-immutable.ts`, the check design 09 §5.2
  names in `static`. It refuses any change to a `.sql` file under `supabase/migrations` that exists at the
  merge base (its content, mode or type, a deletion or a rename), since `supabase db push` would skip an
  edited merged migration on staging; a file added on the branch may still change. `static` runs it on the
  base branch as fetched (never the event's `base.sha`, which can be older) and the PR's head, after
  no-skipped-tests; `pnpm verify` runs it with no argument (the merge base with `refs/remotes/origin/main`, and
  the index and the working tree). The base is named by its full refname, so no tag or branch named
  `origin/main` can shadow it.
- B05b, the strips (part 5b-1): `StatusStrip`, the one strip style (the kinds `test`, `warning`, `info`,
  `neutral` and `error`; a polite live region on Android, assertive for an error, and an announcement on
  iOS; a strip that acts is itself the 48 dp button, read with its action word, "Review" or "Try again",
  and ending in a chevron; `line={false}` drops the 2 dp bottom line for the refused box and Home's
  strips), and `OfflineBanner`, the neutral strip with 05's S-OFF sentence, or "You're offline." alone
  where nothing was loaded, said once for an offline episode. Tokens v1.13 (`size.iconStrip` 16,
  `size.iconStripLarge` 20), read by `AppIcon`'s sizes `strip` and `stripLarge`.
- B05b (part 5b, the snackbar and the spinner): `AppSnackbar` (Paper's snackbar in the inverse colours, a
  message that wraps, our own 48 dp action with a focus ring, 4 s on screen, or 10 s with an action or
  while a screen reader is on, announced once at each showing) and `AppProgress` (the small navy spinner:
  decorative beside a text, a named busy progress bar alone), each tested by role and name. No i18n key:
  the words are the caller's.
- B05b, the states (part 5c-1): `EmptyState` (the icon tile, one line, then one filled action and at most
  one outlined; none for the Inbox), `ErrorState` in two forms (with nothing loaded, the `EmptyState` form
  with an outlined "Try again" and, only when the caller has a help to open, "Get help" at the bottom;
  over data loaded earlier, the acting error strip "Couldn't refresh."; both are busy and disabled while
  the retry runs) and `PermissionState` for a denied location permission ("Open settings" and "Close",
  both required). Each button has its own test id under the state's. A `StatusStrip` that acts takes
  `busy`: disabled and read as busy while its action runs, with the same look and name.
- B05b, the loading skeleton (part 5c-2): `Skeleton`, the placeholder of a first load: after 300 ms, and
  never for a faster answer, rows shaped like a `TripRow` (a white card, the 44 dp tile and three bars) in
  the `skeleton` colour, hidden from the screen reader; "Loading Trips" (`common.loading.a11y`) is said
  once, a polite live region on Android and one announcement on iOS. Static for now: the pulse comes with
  the first animated piece.
- B02a: `pnpm setup:tools` makes a build folder ready: the tools pinned in `tools/ci/versions.json` for
  this platform are installed once per user (`~/.cache/cousj-tools/<tool>/<version>`, or
  `COUSJ_TOOLS_DIR`), each from its pinned URL and refused unless its SHA-256 is the pin, and every build
  folder (git worktree) shares them. On a PC (never in CI) the osv-scanner and Deno gates look there
  first; a local Deno is now checked against its pinned archive before it runs. `pnpm dev:doctor` accepts a git worktree of
  `C:/dev/cousj` and lists the shared tools.
- B08b (part 1a, the shared schemas): `@cousj/schemas`, the zod package of design 09 that parses what the
  server sends back, with a floor of 90 % of lines and branches: the public config (moved from the app's
  boot), an RPC's error body to `{ code, params, hint }` (a code outside the catalogue is `unknown` and
  carries nothing of the body) and the sign-in callback URL to `code`, `refused`, `error` or `invalid`
  (a URL that carries a token is refused; the code is in no other answer). `@cousj/api-client` gains
  `getPublicConfig(client, signal)`, the first typed RPC wrapper; the app's boot keeps its 10 s limit and
  calls it. The app's Supabase client is typed with the generated `Database`, so an RPC that does not
  exist fails typecheck. `packages/schemas/**` is labelled security-critical.
- B02a, the free-memory check (the audit of Thu 26 Nov 2026, T1): `pnpm mem -- --for <job>`
  (`tools/checks/memory-check.ts`) reads free memory and the five biggest holders by program name, and
  answers `ok`, `tight` or `short` for `stack`, `verify-fast`, `verify` or `emulator`. It is advice with an
  override: `short` exits 1, `--force` or `COUSJ_MEMORY_CHECK=off` goes on with a warning, and a reading
  that fails never blocks. `pnpm dev:up:checked` runs it and then starts `pnpm dev:up` itself, so
  `pnpm dev:up:checked --force` overrides a `short` verdict; `pnpm dev:doctor` prints the reading as one
  more line; no hook, no CI job and neither `verify` script runs it. The canary no longer judges an output
  that Node cut short (T11).
- B02a, time limits (audit of 26 Nov 2026, T2): `bounded()` (`tools/checks/lib/bounded.ts`) runs a command
  with a time limit and, at the limit, ends its whole process tree (`taskkill /t /f` on Windows, the process
  group elsewhere); the script then fails with one line that names the command and the limit. The two
  docker runs of the Semgrep gate use it first, 15 minutes each, never below the static job's own limit;
  their containers are named and removed by force at the limit.
- B26 (part 1, the profile screens): `ProfileScreen` (M15) and `EditProfileScreen` (M44) in
  `features/profile`, pure screens fed by props: the full name with the Verified check only when
  `verified` is true and nothing in its place otherwise, the faculty only when the member added it, the
  name and e-mail read-only, no role anywhere; Sign out is a prop. `ListRow` gains two forms the boards
  draw: `overline` (a label over the value) and `destructive` (red, no chevron). The test helpers gain
  `spokenTexts`. The Profile tab keeps B25's shell until M15's Sign out can be confirmed (07 ConfirmSheet).
- B26 (the person card): `PersonCardScreen` (M35) in `features/profile`, a pure screen fed by props: the
  full name, "Verified" and its line as one focus stop only when `verified` is true and nothing in their
  place otherwise, "Signed in with a USJ account" as plain text for every member, the faculty only when
  the member added it, this trip's weekly day for a series, no role; Report and Block side by side,
  Report alone for a prospect.
- B08b (part 1b, the error texts): `lib/errors.ts` turns a parsed RPC error or one of the app's own codes
  into its `errors.*` key and parameters (a code the build has never seen reads as `errors.unknown` with its
  caller's reference); every code of the server's catalogue has its `errors.<code>` string, eleven of them
  drafted until the student answers; `error-catalogue.test.ts` keeps the migrations' hints,
  `RPC_ERROR_CODES` and `en.json` in step and names the four internal faults; a wrong build profile is
  named as `APP_ENV`.
- B24 (part a, the first-run writes): `confirm_age_18`, `accept_legal_document`, `attest_driver` and
  `record_consent` (03 §4.1), with `private.complete_onboarding` stamping `onboarded_at` once the 18+
  attestation and the current charter and privacy notice exist (no faculty, campus or role); each text's
  current version is checked; consents are audited; `limits.consents_per_day` (20, 08 §14.2).
- B24 (part b, the first-run reads): `get_legal_document` gives the current published text of a kind to a
  signed-in member, never to anon; `get_my_account_state` gives the caller its own account state for the
  boot runner (status, onboarding, the 18+ attestation, the texts awaiting acceptance, the driver attestation,
  its staff roles and preferences), also while suspended or banned.
- B25, the inbox's database part: `list_notifications` (the caller's own inbox, newest first, in keyset
  pages of 1 to 50 with `p_before` or `p_after`), `mark_notifications_read` (null = all; at most 100 ids)
  and `get_unread_counts` (the bell's count). A suspended or banned member may still call them, a member
  being deleted may not; a cursor that is not one of the caller's rows is `not_found`. Push registration
  stays B13a's `register_push_token`.
- B26 (the database part): `profiles.verified_at`, the Verified milestone, granted to no member, and its
  owner-only reader `private.is_verified`; `get_my_profile` (the caller's name, own e-mail, `verified`,
  faculty and home campus), `list_faculties`, `update_my_profile` (sets or clears the faculty and home
  campus), `update_my_preferences` (language, "Drivers may invite me") and `get_person_card` (the name,
  `verified`, the optional faculty; `not_found` outside the caller's ride context). No phone column anywhere.
- B27 (part 1, the location guard; 08 L-2, PT-LIVE-06): a lint rule in the app's shared config refuses
  `requestBackgroundPermissionsAsync`, its hook `useBackgroundPermissions` and `startGeofencingAsync` in every
  app TypeScript file (a member, a destructured or imported name, a string or template key); a planted call
  turns lint red.
- B28 (part 1, the trip tables): `trips` and `trip_stops` with their CHECKs, the driver's overlap exclusion,
  the status edges of 02 §9 and the trip link helpers (the driver alone until B31 and B33); read through RLS
  only, a stop's owner never granted; no client write.
- B25 (the links, pure TypeScript): `parseLink` (`apps/mobile/src/lib/links.ts`) reads a deep link of design
  05 §12 into a route of the route table, `unknown` or `invalid`: only the build's own scheme and the
  listed paths, a lower-case UUID v4 for an id, the listed parameter and nothing more, at most 500
  printable ASCII characters; a link that carries a token is refused (also after a leading `?`), the
  sign-in callback is named and never read, and a refusal carries nothing of the link. The five paths
  05 §3.2 retired (changes, wrap-up, ride request, repeating trip, weekly seat) are `unknown`.
  `notificationRoute` gives the screen a tap on each of the 58 member notification types opens (05 §11):
  the changes and wrap-up types open the trip with a `sheet` marker, the series types the trip or My
  trips; a malformed id makes any type invalid, and a type outside the table opens the inbox. No screen
  uses them yet. 05 §6.10, §11, §12.1 and 03 §3.20 amended.
- B24, the restricted page (screens, part 3): `RestrictedScreen` (M09 "Account suspended" or "Account
  closed", in the first-run page's pattern: the headline, in grey "Until Mon 12 Oct · Reason: …" or the
  reason only and the cancelled-trips line, the Download my data, Delete my account and Help & contact
  rows, an outlined Sign out at the bottom; test IDs `restricted.<element>`). Only a known reason code
  shows its category, never the moderator's words. A pure screen fed by props: no route file yet (the boot
  runner wires it). Delete my account takes the `delete` icon, as on M58 (a11y checklist D-9, DR-8).
- B24, the update and not-found pages (screens, part 2): `UpdateRequiredScreen` (M10: the USJ logo, the
  sentence, Update or Try again as a 48 dp button with its icon; it scrolls at a large text size; test IDs
  `update.<element>`) and `NotFoundScreen` (M68: one sentence
  and "Go to Home") with its `+not-found` route. Pure screens fed by props: no server call and no
  navigation guard yet. Not drawn yet: Emergency on M10 (X5).
- B24, the first-run page and the driver page (screens, part 1): `CharterScreen` (M06 "Before you start":
  the terms in a named, outlined box that scrolls on its own, the two tick boxes, Continue disabled until
  both are ticked, Sign out) and `DriverAttestationScreen` (M08 "Before you drive": the two statements, the
  two facts, Confirm), laid out as their boards draw them. `AttestationItem` gains `dense`: the box first,
  a 36 dp row, a 48 dp touch area. Pure screens fed by props: no server call and no navigation guard yet.
  Not drawn yet: the terms box's bottom fade, the brand font and the boards' two glyphs for M08's facts.
- B15 (slice, the route quotes publish_trip needs): `private.route_quotes` (immutable, no client access, its
  FK to `trips`), `svc.store_route_quote` for publish quotes (the service only; a shape check that refuses
  any traffic value or price) and `private.check_publish_quote` (the caller's own quote, same pin, campus and
  direction, else `quote_expired` once expired). The `trip-quote` Edge Function and OSRM are still to come.
- B28 (part 2a, publishing a trip): `publish_trip` for a one-off trip to or from one campus, with 03 §4.2's
  checks (the campus, the caller's quote, the pin's area, seats and texts, the lead, horizon, local window and
  promise, the driver's own overlap, 10 a day, the current live-location consent), idempotent; the trip and its
  two stops come from the quote; `trip.publish` in the audit trail. A placeholder live-location notice on the
  local stack only.
- B28 (part 2b, reading a trip): `get_trip` gives the driver the trip page (times, seats, the encoded route, every
  live stop at its exact point, the driver's name and mark), any other active member `not_found` and an
  inactive caller `account_inactive` (suggested, waiting for the student);
  `svc.get_trip_for_quote` (the service only); the `trip:` topic for the driver and `trip.updated` in the
  database's status-only broadcast, proven live in the integration suite (PT-RT-01, the trip part).
- B30 (part 1a, the search's database part): `search_trips` finds the trips to or from one campus a
  passenger can ask to join (E1–E8 and E11: requestable, same campus and direction, ±30 min, a free seat, a
  route within 3 km, not one's own, not blocked either way, an active driver; the pin inside Lebanon and
  1–100 km from the campus), ranked by the detour estimate, then the time fit, at most 20, 60 per 10 minutes
  and 400 a day; each row has no driver id and only the trip's two ends. `get_my_recent_campuses` gives up to
  three campuses the caller chose. New settings: `match.detour_bucket_s`, `match.max_results`,
  `limits.search_per_10min`, `limits.search_per_day`, `visibility.stops_before_acceptance` and
  `visibility.departure_pin_before_acceptance`.
- B30 (part 1b, the stops a searcher sees): `search_trips` now returns each pickup or drop-off between the
  two ends as `visibility.stops_before_acceptance` says: an area by default (the student's Q33: the cell the stop
  falls in, about 410 m in a busy town and 820 m elsewhere, drawn as a 500 m or 1,000 m circle whose centre lies
  26 m outside the cell, so never on a pin; the stops of one cell counted together; the nearest public place's
  locality), the nearest public place within 1 km or a 500 m grid point (`snapped`), or the point
  (`exact`); never the passenger's name, label or times.
- B31 (part 1a, the seat request's table): `ride_requests`, read by its passenger and driver only. A pending
  request links the requester to the trip row (no stop row; `get_trip` gives it the ends from part 1c), unless either
  side blocks the other or the requester is not an active member; and it links the two members to each other's
  profile and card, unless a block, an inactive viewer or a banned or deleting subject. Suspension and ban close
  pending requests with RQ-6 (B40). No RPC writes it yet (part 1b).
- B31 (part 1b, asking for a seat): `create_ride_request` asks for a seat on a visible, scheduled trip from a pickup
  pin with an optional note (the pin rounded, the texts normalised, 5 pending and 20 a day), refusing a late, full,
  duplicate or clashing request and the driver's own trip (`own_trip`), and tells the driver (a push);
  `withdraw_ride_request` takes a pending request back and tells the driver in-app. The search no longer shows a
  trip the member has already asked for, while that request is pending or accepted (04 E9).
- B31 (part 1c, the request reads): `get_trip` gives a pending requester the trip with its two ends, the other
  stops as a searcher sees them (no stop's legs, order or ETAs), its own request and the estimated pickup, and the
  driver the count of pending requests;
  `get_ride_request` gives a request to its two members; `list_ride_requests` the boxes to answer, sent and the
  last 7 days' history, 50 rows a box, no row across a block; in the boxes and in get_trip a suspended, banned or deleting member shows no
  name or mark. `get_my_recent_campuses` also counts the campuses of the member's own requests.
- B31 (part 1d, the request expiry): the minute job `trip-tick` expires the pending requests past their expiry and
  tells the passenger (a push); one `job_runs` row a tick, a failing sub-step recorded without stopping the others.
- B33 (part 1a, the bookings table): `bookings`, one seat on one trip, read by its passenger and driver only, and
  by neither while a block separates them, with one live seat per member and trip and no two live bookings of one
  member at once; its status edges; a pickup or drop-off names its booking; an accepted request names its booking.
  The fixtures gain U-ACC's booking on T1, U-CXL's cancelled one and U-BLK's cancelled one on T2. Accepting a
  request comes in later parts.
- B33 (part 2a, the insert quote): the quote service also stores a driver's insert quote for a pending request (the
  trip's stops in order plus the new pickup or drop-off, the legs and the shifts) and shows its detour and times on the
  request; the check the accept will run refuses another request's quote, a changed route, a mismatched stop and an
  expired quote.
- B33 (part 2b, accepting a request): the driver accepts a pending request with its insert quote. The passenger gets
  a confirmed seat and a stop on the route (a pickup promised at its time, or a drop-off), the trip one seat less
  and a new route; the passenger's other pending requests for the same outing are withdrawn and their drivers told;
  a passenger whose pickup moves more than 5 minutes later may cancel for free and is told, and no promised pickup
  ever moves earlier. An expired request expires, an unavailable passenger's request is cancelled; a full trip, a
  clash with the passenger's other plans, a stale or wrong quote and an unacknowledged late arrival are refused.
  For now (doc item 19 (f)), only the driver sees the route once a rider is on it, the trip leaves search, and a
  requester gets no estimated pickup on it.
- B33 (part 2c, declining a request): the driver declines a pending request and the passenger is told; an expired
  request expires instead, and an unavailable passenger's request is cancelled. A request once accepted can no longer
  be declined or withdrawn.
- B36 (part 1, cancellations): a passenger cancels a seat (`cancel_booking`; late under 2 h unless the trip was
  edited or the grace runs, with an explicit confirmation), the driver removes a passenger (`remove_passenger`) or
  cancels a trip not yet started (`cancel_trip`; late under 12 h with a booked passenger, with a confirmation and a
  reason), and the app reads the terms first (`get_cancel_terms`). Each cancel frees the seat and the stop, marks the
  route for a recompute, tells the other side, and records one confirmed late-cancel mark when late. No money moves.
- B36 (part 2, the Trips tab's read): `list_my_trips` returns the member's own trips in a range of departures (at
  most 31 days), as driver and as passenger, soonest first, with the All, Driving and Riding filter. A cancellation
  still ahead stays listed for 24 h, a past trip for 30 days; a seat across a block is left out.
- B36 (part 3a, trip edits without a quote): the driver changes the seats or the note of a trip (`update_trip`;
  the seats only go up once boarding starts, never below the booked ones; `version_conflict` when the trip changed
  meanwhile). Each edit is recorded (`trip_changes`), frees the passengers' cancellation until the departure and
  tells the passengers and pending requesters. A passenger reads what changed (`get_last_trip_change`) and keeps
  their seat (`acknowledge_trip_change`). The departure, the latest arrival and the pin follow with part 3b.
- B36 (part 3b, trip edits with a quote): the driver moves the departure, the latest arrival or the start (the end
  from the campus) of a scheduled trip with an edit quote for its current route, under the publishing rules (a
  15-minute lead for a new departure); a route that misses the promise needs a confirmation. Every pickup is
  promised again at its new time, the seats moved by more than 5 minutes are recorded, a moved pin is recorded as a
  distance only, and the pending requests' expiry follows the new departure. A passenger reads their pickup's new time.
- B33 (part 3a, your own seats): publishing a trip, or asking for a seat, is refused when you already hold a seat
  at that time, or (when asking) a seat for the same outing that day.
- B15 (part 4a, the route cache): `private.route_cache` (02 §6.2.4; no client access), `svc.store_route`
  (the service only; a shape check that refuses a source, a pin or a traffic value; a pinned row is never
  overwritten) and `svc.read_route` (null on a miss; a hit touches `last_used_at`).
- B30 (part 1, the trip card): `lib/time.ts` writes every time in Asia/Beirut whatever the phone's zone
  ("07:30"), a range with a thin space on each side of the en dash and kept on one line by word joiners,
  and the pickup range (the later of the ETA and the promised pickup, ± 2 min). `TripCard` is a search
  result on M23, from typed props: to a campus "Pickup" over the range and "Arrives by" over the
  driver's promise, from a campus "Leaves CST 17:30", the times in navy, and the driver row as a second
  button: the full name, the Verified check only when earned, the seats chip before the chevron. No
  server call yet; the ride status line comes with the `upcoming` variant (a search result has none),
  the disabled state and the promise-risk chip with a later part.
- B35 (part 1a, the chat's building blocks; pure components, no server call): `lib/time.ts` gains the
  Beirut date line ("Mon 5 Oct") and the gap in Beirut calendar days; `ChatBubble` (mine at the end in
  the navy tint, theirs at the start in the received grey, plain text, the time under it, sending, sent
  or failed with Retry, read "Karim Haddad, 07:21: I'm at the pickup"), `QuickReplies` (a row of 48 dp
  chips that each send a code) and `ChatComposer` (1,000 UTF-16 units, cut without splitting a code
  point, the counter from 800, the round navy send button, disabled while empty or sending);
  `AppIconButton` gains `filled`.
- B35 (part 1b, the message thread; no server call): the chat feature's quick-reply sets for the
  passenger and the driver (05 §13.4), written in the sender's words ("I'm at the pickup point" from the
  driver), and `MessageThread`, the messages oldest first with a Beirut day separator before each day
  ("Yesterday", "Today", "Mon 5 Oct") read as a header, theirs read with the other member's full name and
  mine as "You", and the empty line "Say hello or use a quick reply.".
- B35 (part 1c, the Chats-tab row; a pure component, no server call): `ConversationRow` is one row of
  M14 (S0-119), two lines like a messaging app: the 40 dp initials avatar, the full name with the
  Verified check only when earned and the time of the last message, then the last message ("You: " for
  mine), in the stronger weight with the red count while unread; a read-only row greyed (the time too;
  still unread, it keeps the weight and the count), starting "Read-only · ". The whole row is one button read as one ("Karim Haddad, Verified, 1 unread, …, 07:12").
- B35 (the conversation screen M42; typed props, no server call): `ChatHeader` (Back, one header
  button with the name, the Verified check and the trip line that opens the person card, the trip as its
  accessibility action, More), the read-only banner with the deletion date or "Kept for a report" and no
  composer, the thread scrolled to the newest, the quick replies of the member's side only from T−60 until
  arrival (`quickRepliesOpen`), the composer, and a polite announcement of each new message from the other
  member while the screen is focused.
- B25 (part 1 of the inbox, the row; a pure component): `NotificationRow` is one inbox row (05 M43,
  S0-121): the 40 dp disc of its kind (teal only for good news), the title on one line, the
  description with the time at its end, and while the row is new the stronger title, the navy dot and
  "Unread" first in its one name; no tinted background. `lib/time.ts` gains `formatWeekday`, the
  Beirut weekday short ("Sun") or long ("Monday").
- B31 (part 1, the trip sheet and the request sheet): M26's sheet for a passenger before a seat is
  booked, from typed props: the title line ("Mon 12 Oct · To CST Mar Roukoz", "Today" and "Tomorrow"
  by the Beirut calendar), the trip card's two rows and driver row, and the bar's one action, "Request
  a seat", or the strip "Request pending" with "Withdraw request". M27's content: the driver's full
  name with the day and the campus, your pickup with its range and the minutes it adds, the optional
  note sent trimmed, no expiry line, and "Request a seat" with its busy and error states. No server
  call, no map and no sheet around them yet; the stop list and the other roles come with later parts.
- B36 (screen part 1, the Trips list; typed props, no server call): M12's content as one list, the
  chips All · Driving · Riding, "Upcoming" by Beirut day ("Today", then "Mon 12 Oct", read in full),
  then "Past", one `TripRow` per trip that opens it: riding to a campus "Pickup 07:39 – 07:43" over the
  driver's full name and Verified, driving "Leaves 17:30" over "2 passengers, 1 seat left", a completed
  past drive "Left 17:30", and the states Confirmed, Open, Cancelled by driver and Completed. `TripRow`
  gains the weekly line, "Every Monday" with the repeat icon (S0-106), its weekday from the inbox's
  `formatWeekday` (B25).
  The chips are one radio group (B28's `DateChips`), the chosen one selected; a first load shows the
  chips, "Upcoming" and the Skeleton rows, read "Loading Trips".
- B30 and B28, two pure pieces ahead of their screens: `CampusPicker` (07 §5.2; M22's campus step), a local
  search over the campus rows it is given (short name, name, code and aliases, whatever the case or the
  accents), "Recent" (three at most) and "All campuses" by `sort` as one radio group of 56 dp rows with
  05 §4.8's test ids (`find.campus.<code>`), the line "No campus matches 'xyz'." and, while the search holds
  text, a 48 dp "Clear search" button that empties it (05 M22's full list one tap away); and
  `features/publish/draft.ts`, the draft's time rules (05 M18: the minimum lead, the 05:00–22:59
  Asia/Beirut window, the 3 h span, the promise), which take the clock and the settings as arguments and
  answer with error codes. Waiting for the student, so not built: the rows' leading marks (the tokens have
  no `history` icon name and no 36 dp mark size). 07 §5.2 and 04 §4.5 now say that "All campuses" lists
  every campus, and 05 M18 that the promise is `≥` the departure plus the drive.
- B28 (part 1, the publish form and its fields): the publish form state (`features/publish/form.ts`: a
  new campus or direction clears the times; M16's Next only when the step is complete and draft.ts finds
  no fault), the Beirut days (`when.ts`: today and the next 7 days, the instant of a Beirut date and
  time across the clock changes), `DateChips` (one radio
  group of chips) and `TimeField` (a read-only field that opens the phone's own time picker, 24 hours, in
  Asia/Beirut). New dependency: `@react-native-community/datetimepicker` 9.1.0 (native; ADR 0012).
- B28 (part 2, the first publish screens), fed by props (no server call, no map yet): M16, route and
  time (the driver's `RouteCard` with the car mark and 05's empty prompts, an empty campus row while no
  campus is chosen that opens the `CampusPicker`, the day chips, the time fields of the direction, the
  usual drive to a campus, draft.ts's faults in 05's copy under their field, Next off until the step is
  complete and clean), and M19, the Seats row (3 by default) and Next, each under the step's top bar ("1
  of 3", "2 of 3"; Android's small bar, the iPhone's round back button and centred title).
- B30 (part 2, "Where to?"), fed by props (no server call yet): M22, the `CampusPicker` until a campus is
  chosen, then on the same page the passenger's `RouteCard`, the day chips, "Arrive at {{campus}} by"
  or "Leave {{campus}} at", and Search, off until the campus, the point and the time are set; the
  passenger's empty point row is named by its caption.
- B30 (part 3, the results), fed by props (no server call, no map yet): M23's list, the count heading,
  each result a `TripCard` in the server's order, the card opening the trip and the driver row the
  person card, the empty line naming the window and the campus, the error state, and Post my request
  in the bar; `EmptyState` gains a spoken form for its line.
- B25 (part 2 of the inbox, the screen M43; a pure screen, no server call): Today, then Earlier, in
  Beirut days; each row's words rendered on the phone from its type's key and its ctx, for the four
  types the copy draft words (a seat request, the hour-before reminder, a driver's change, an accepted
  invite), "Trip update" for every other; the time at the row's end (the clock today, "Yesterday", the
  weekday, then the date); "No notifications yet." with no action; a tap hands `notificationRoute`'s
  answer to the route, and the route is told once that the inbox was seen, to mark it read.
- B25, the tab bar (ADR 0011): `AppTabs` in `src/ui`, expo-router's `NativeTabs` on iOS (iOS 26's
  glass bar, `error`-red badges in the normal and the selected state) and `expo-router/js-tabs` with
  Paper's `BottomNavigation.Bar` on Android (the red `CountBadge` in the icon, labels capped at 1.5×),
  both from one `TabSpec` table: the five tabs, their 07 §4 glyphs, nothing at 0, "9+" above 9, and
  the tab read once with its count ("Requests, 2 to answer").
- B25, the tab shells: the routes `(app)/(tabs)` with Home (M11, blank until B30) and Trips, Requests,
  Chats and Profile (M12 to M15), each in its own native stack for iOS's large title; Trips, Requests
  and Chats show 07 §5.11's lines (Chats: 05 M14, S0-119), high under the title on each board's page
  colour. The app now opens on the Home tab for an active member, not the About stub; the `launch` flow
  follows, but it cannot pass on a cleared, signed-out start until the welcome route exists (issue #184).
- B23 (part a1, the demo seed's people): `node tools/seed/seed.ts` prints the demo seed's SQL for the local
  database, dated from the reset: the 40 fictitious members of `packages/test-fixtures/personas.json`
  (accounts, Keycloak identities, states, staff roles, 18+ and driver attestations, charter and privacy
  consents, blocks). The same instant gives the same bytes; the script refuses a database that holds any
  account, and the integration suite loads it through the database's own constraints.
- B24 (the data layer, part 1: the first run's typed reads): `@cousj/schemas` parses the answers of
  `get_my_account_state()` and `get_legal_document(kind)` (`LEGAL_DOCUMENT_KINDS` in the enum's order), and
  `@cousj/api-client` calls them as `getMyAccountState` and `getLegalDocument` under the caller's abort
  signal. Each returns the parsed answer or the parsed RPC error, so the boot can tell `account_inactive` or
  `not_found` from a fault; a malformed answer, or a text of another kind than the one asked for, is the
  `unknown` error and keeps nothing the server sent. A fault on the way, which supabase-js resolves rather
  than rejects, is `timeout`, `network` or `edge_blocked` (with the support ID, never the page; 05 §4.4,
  §7.4). The parsed account state keeps no staff role. No
  screen calls them yet: the boot runner comes next.
- B24 (the data layer, part 2: the first run's typed writes): `@cousj/schemas` parses the answers of
  `confirm_age_18`, `accept_legal_document` and `attest_driver`, and `@cousj/api-client` calls them as
  `confirmAge18`, `acceptLegalDocument` and `attestDriver` under the caller's abort signal. Each returns the
  parsed answer, the parsed RPC error (`invalid_input`, `account_inactive`) or a fault on the way, settled as
  the reads are; an answer that does not confirm the write, or one for another text or version than the one
  accepted, is the `unknown` error and keeps nothing the server sent. No screen calls them yet.
- B24 (the first run's submit): `acceptFirstRun` sends what M06's Continue records (each awaited text at the
  version M06 showed, the charter then the privacy notice, then `confirm_age_18`) and `submitDriverStatements`
  what M08's Confirm records (`attest_driver`). Each stops at the first error and hands it on as an `AppError`
  that `errorText` words; nothing is sent once the caller's signal has aborted, and an awaited text with no
  published version, or not shown at the version awaited, is refused before any call. No screen calls them
  yet: the wiring part does.
- B23 (part a2, the demo seed's trips): the demo seed adds the 22 trips of `supabase/seed/demo.json` with
  their stops (12 upcoming, one to or from each campus, Karim's T1, T2 and his trip today; 10 past), each with
  a stored estimated route line, so search can run without OSRM, and the Verified marks of 02 §14.3. Every
  upcoming trip stays inside the 7-day horizon, whatever the hour of the reset.
- B24 (the data layer, part 2: the boot runner of 05 §6.1): `runBoot` reads `get_public_config()` and, with a
  session, `get_my_account_state()` under the 10 s limit, keeps the `account_state_cache` of 05 §7.6 (its four
  fields only) in AsyncStorage, and feeds `decideBoot`. Offline, by the device's word or a read that finds no
  network, it routes on that cache; a timeout or a blocked answer is M01's "can't reach". Not wired into the
  root layout yet.
- B25 (the inbox's typed calls, part 1, the parsers): `@cousj/schemas` parses the answers of
  `list_notifications`, `mark_notifications_read` and `get_unread_counts`. A parsed row keeps no deep link (the
  app routes from its type and ctx); a malformed answer is null. Nothing calls them yet.
- B23 (part a3, the local reset): `pnpm demo:reset --target local` resets the local database, puts back the
  local sign-in and Realtime settings, then loads the demo seed dated from that moment, each step with a time
  limit; `--target staging` waits for the staging host (B16), and every other target is refused.
- B23 (part b1, the holiday calendar): `public.holidays` (02 §6.2.3; members read every row, no client write)
  with the reference days of USJ's 2026-27 calendar in `supabase/seed.sql` (All Saints' Day to Eid al-Fitr,
  the Christmas and New Year break day by day, Eid "to be confirmed"), and `private.is_holiday`, where a
  closure of one campus is no holiday at another (T-CAMP-3).
- B26 (the legal texts' Markdown reader, pure TypeScript): `parseMarkdownLite`
  (`apps/mobile/src/lib/markdown-lite.ts`, 05 §2) reads a legal document's `bodyMd` into headings (`#` to
  `###`), paragraphs and bullets (`-` or `*`), each a list of text, bold (`**x**`) and link spans. A link is
  kept only when written `https://` in printable ASCII with a host and no user name or password (08
  BR-10.2), and carries its parsed URL and host; any other link, raw HTML, an image, an autolink or an
  unclosed marker stays text, written as it came. A 100,000-character text is read in linear time. No
  screen uses it yet: M66's renderer and route come with M66.
- B26 (M66, the legal document viewer): `/legal/charter`, `/legal/privacy_notice` and `/legal/licences`
  (`apps/mobile/src/app/(public)/legal/[doc].tsx`, 05 §3.2) open `LegalDocumentRoute`; any other kind is M68.
  Signed in, it reads `get_legal_document` under a 10 s abort and shows the title, "Version · date" (Beirut)
  and the body; loading is S-LOAD, a failure S-ERR with Try again, `not_found` M68. With no session it calls
  nothing (02 DM-2) and shows M68 until the bundled copy exists. `LegalMarkdown`
  (`src/features/legal/components/`) draws the parsed text as plain React Native text, no WebView: headers,
  body, bullets, bold, and https links that ask first, naming the host, and open the system browser only on
  Open (08 BR-10.2).
- B24, the environment ribbon (part P2): `EnvRibbon` (05 §4.7, 07 §5.9 UI-9), the full-width bar of every
  build whose `APP_ENV` is not production: "STAGING · fictitious data" in labelMedium, `onEnvRibbon` on
  `envRibbon`, at least `envRibbonHeight` (24 dp) and growing with the text, one element named "Staging
  build, fictitious data"; nothing in production. An optional `label` (later `app.environment_label`)
  replaces the build's name. Not mounted yet: `app/_layout.tsx` takes it in a one-line follow-up.
- B24 (the boot gate of 05 §6.1 and §3.1): `BootProvider` reads the session, runs the boot runner with this
  build's version and platform, and runs it again on `SIGNED_IN` (not the one auth-js replays for a stored
  session at a cold start) and `SIGNED_OUT`, dropping a superseded run; `useBoot()` gives the state and M01's
  Try again. A session read that takes over 10 s is unreachable, and a stored session whose refresh was
  refused, at a cold start or on a session read while the app runs, is `auth.session_expired` (a refusal from
  auto-refresh alone still lands with no reason). `bootHref` and `isAllowed` hold 05 §3.1's guards, and
  `BootRedirect` replaces a path the state does not allow with the state's route. Not hooked into the root
  layout yet.
- B24 (M10's route, 05 §3.2 `update-required.tsx`): `UpdateRequiredRoute` reads the boot gate. A build below
  `app.min_version` gets Update, which opens the app's Play Store page in a production Android build and runs
  the boot again on the iPhone, in staging and in development (no store or test build link is known there
  yet), busy like Try again; maintenance gets Try again, busy while the boot runs again. The maintenance end
  time shows as "…" until a setting gives it. A re-run that cannot reach the server keeps the page with its
  button free; any other state draws nothing.
- B24, the restricted route (part 4): `app/restricted.tsx` opens M09 at `/restricted`. `RestrictedRoute`
  reads `get_my_account_state()` under a 10 s limit: the Skeleton while it loads ("Loading your account"),
  the error state with Try again when it fails, "Account suspended" with its Beirut date or "Account
  closed", and back to the index when the suspension has ended. Download my data, Delete my account and
  Help & contact open `/privacy/export`, `/privacy/delete` and `/help` (M68 until those pages are built);
  Sign out signs out on this phone, then goes to the index. No reason is shown until B40.
- B38 (part 1, the Navigate URL builders of 04 §4.4.2): Google Maps' universal URL with every remaining
  stop it takes (9 waypoints in the app, 3 in a browser, cut after the limit so no stop is skipped), Waze
  and Android's `geo:` intent with the next stop; coordinates only, never a member's name.
- B31: the PersonRow, SectionHeader and Divider primitives (07 §5.13): the full name with the Verified
  check only when earned, one 48 dp button to the person card; no role and no faculty.
- B18b (part 1, the shared components of 06 §8.2): the console's `StatusBadge` (five tones from the token
  variables of `tokens.css`, the label always shown, so a state is never told by colour alone), `UserChip`
  (the display name only, "Deleted member" for a pseudonymised account, a link to `/users/:id` only when the
  viewer may open the member) and `DateTime` (Asia/Beirut whatever the PC's zone, "Mon 12 Oct 2026, 07:30"
  in a `<time>` with the ISO instant and a "Beirut" title, and the queues' relative age, "3 h ago"), with
  their `console.*` strings. No page uses them yet.
- B24, the "How CoUSJ works" sheet's content (M11, S0-88): `HowItWorksSheet` in `features/home`, the
  title (also the sheet's accessible name), the three numbered steps as a list and a filled "Got it", the
  only control; it scrolls at a large text size. A pure component fed by props: the modal sheet, the
  "seen" record and the Home screen come later. The `home.howItWorks.*` keys and `common.gotIt`.
- B26: the typed calls of the member's own profile: `parseMyProfile` in `@cousj/schemas` (the eight fields
  of `get_my_profile`'s answer, no badge, role, status or Verified date) and `getMyProfile` and
  `updateMyProfile` in `@cousj/api-client` (both fields sent, a null clears one).
- B25 (the inbox's typed calls, part 2, the calls): `@cousj/api-client` calls them as `listNotifications` (the
  newest page, or one `before` or `after` a row the app holds), `markNotificationsRead` (some rows, or every
  unread one) and `getUnreadCounts` under the caller's abort signal, parsed with part 1's parsers and settled as
  the first run's reads are. A malformed answer is the `unknown` error and keeps nothing the server sent. No
  screen calls them yet.
- B24 (M06's route): `(onboarding)/charter` opens "Before you start" wired to the server. Its hooks
  (`features/onboarding/queries.ts`) read the account state, then each awaited text with a published version,
  the charter first, under 05 §6.1's 10 s; a progress bar read "Loading Before you start" while they load, a
  failed read is the error state with its sentence and Try again, and a member with nothing left to accept
  goes to the index. Continue accepts the awaited texts at the versions shown and confirms 18+, then goes to
  the index; a refusal is a snackbar with its sentence and the boxes unlock, and one a newer text explains
  reads the texts again. Sign out ends the session on this phone. Each text's body shows as plain paragraphs
  split on blank lines until the legal renderer is on main.
- B18b (the console's shared components of 06 §8.2): `ErrorMessage`, an alert that shows an RPC's code as
  its `errors.<code>` sentence, an unknown code as `errors.unknown` with the caller's reference and nothing
  the server sent, and `edge_blocked` with its support ID (or none), with no Retry. Deciding that an answer
  is a block page waits for the console's fetch layer, and the GlitchTip event for its error reporting.
- B25 (the inbox's data hooks): the app's `features/notifications/queries.ts` gives the inbox `useInbox` (the
  newest page under the 10 s limit, aborted when the inbox closes, its rows held as they were on opening so the
  new ones keep their dot; retry and older pages, a `not_found` cursor being the end of the list), its
  `markAllSeen` (every row read, once per visit, best effort, sent only once the newest page has answered or the
  inbox has closed) and Home's bell `useBellCount`. No screen uses them yet.
- B25 (push registration, part 1, the typed calls): `@cousj/schemas` parses register_push_token's and
  unregister_push_token's answers (`parsePushRegistration`: the registration confirmed, else malformed;
  `parsePushUnregistration`: removed true or false, both answers), and `@cousj/api-client` calls them as
  `registerPushToken(client, { token, platform, appVersion }, signal)` and `unregisterPushToken(client, token,
signal)`, settled as the other writes: the parsed answer, the server's error (invalid_input, rate_limited,
  account_inactive) or a fault on the way, never both. Nothing logs or keeps the token.
- B26: the own profile's data hooks for M15 and M44 (`apps/mobile/src/features/profile/queries.ts`):
  `useMyProfile` (loading, error with retrying, ready; retry; 10 s limit; aborted on unmount) and
  `useSaveMyProfile` (busy and error; a second tap ignored; the saved profile handed to M15). Not wired into a
  screen yet.
- B24 (M08's route): `(app)/driver` opens "Before you drive" wired to the server. Confirm sends both
  statements at the wording version shown (`driver_licence_insurance@v1`, 08 §20.8) to `attest_driver` under
  05 §6.1's 10 s; while it runs Confirm is busy and the boxes are locked. Once recorded the page goes back to
  the trip being written, or to the index when nothing opened it; a refusal is a snackbar with its sentence
  and the boxes unlock. Nothing opens the page yet: the publish flow will.
- B26 (the reads of the person card and the faculty list): `@cousj/schemas` parses the answers of
  `get_person_card` and `list_faculties` (`parsePersonCard`, `parseFaculties`), and `@cousj/api-client` calls
  them as `getPersonCard` and `listFaculties` under the caller's abort signal, settled as the first run's reads
  are. The card keeps the Verified mark only as the boolean `verified` and drops any other key; a card of
  another member than the one asked for is refused. No screen calls them yet.
- B26 (the person card's and the faculty picker's hooks): `usePersonCard(userId)` reads `get_person_card`
  under the 10 s limit and is loading, notFound, error (with `retrying`) or ready; `not_found` is its own
  notFound state, for M68, so a blocked member is never named; an id that is not a UUID is notFound with no
  call; a read is aborted when the id changes or the screen goes, and its answer dropped.
  `useFaculties()` reads `list_faculties` once per mount, with retry. No screen uses them yet.
- B24 (the boot gate in the root layout, 05 §3.1): `_layout.tsx` wraps the Stack in `BootProvider` and mounts
  `BootRedirect`, which sends update required to `/update-required`, restricted to `/restricted`, a first run to
  `/charter` and signed out to `/welcome`; an active member stays where Home sends them (the About stub until the
  tabs exist), and unreachable moves nowhere (M01's splash comes with B08b). `/restricted` (#165) and
  `/charter` (#170) have their routes; `/update-required` and `/welcome` do not yet, so on a phone those two states
  show M68 "This page isn't available" until their route files land; the layout test stands blanks in for them.
- B14a (part 1, the map style): `tools/map-style/build.ts` builds `cousj-light` (07 §6) from the pinned
  OpenFreeMap Liberty: map style D's overrides with every colour from the map tokens, the hill shade, 3D
  buildings and area hatching removed, names in English, POIs with a Latin name only, and no host in the
  bundled style (the app fills the tiles, glyphs and sprite from config). NOTICE names the style's licences.
- B14b (part 1, around the map; plain React Native, no map library yet): `MapControls`, the column of
  48 dp round buttons (zoom in, zoom out, the whole route, my location) at elevation level 2, hidden at
  the sheet's full height; `AttributionControl`, the always-visible credit "OpenFreeMap © OpenMapTiles
  Data from OpenStreetMap" on its 82 % white plate, one link to the OpenStreetMap copyright page.
- B14b (part 2, the stop list; plain React Native): `StopList`, the map's text twin (07 §5.4): one row per
  stop read as one sentence in its visual order (P11), the approximate area with no name before acceptance
  (S0-95), the short name after it and never "Verified", the teal You node and chip, the trip-day status
  (Waiting, Picked up, Absent, Dropped), the campus, and the driver's promise last.
- B14a (part 2, the map files): `pnpm tiles:build` (`tools/tiles/build.ts`, ADR 0016) writes what a host serves
  under `tiles.<domain>/`: `lebanon-<date>.pmtiles` from Planetiler 0.11.2 (by digest) on Geofabrik's Lebanon
  extract (checked by its MD5), the Noto Sans glyphs and OpenFreeMap's `ofm_f384` sprite (each by SHA-256); an
  archive whose bounds miss a campus is refused. `--settings` prints the host's four `map.*` values. The style
  now passes `gl-style-validate` (`@maplibre/maplibre-gl-style-spec` 26.11.0) in the tools tests.
- B08b (part 2a, the sign-in screens): `expo-web-browser` 57.0.3 (the student's answer Q77, ADR 0008);
  the sign-in flow in the system browser's auth session (cancelled, refused, network and unknown as
  `errors.*` codes, one exchange per code); Sign out, which always clears the stored session and, on the
  test login server only (`EXPO_PUBLIC_IDP_END_SESSION_URL`, never in production), also opens Keycloak's
  logout page so the next persona signs in cleanly; M02's sign-in page (offline for a network failure)
  and M03's "Signing you in…" as pure screens; the build's values read at boot, a bad one showing M01's
  problem state.
- B33 part 1 (the Requests cards, M13): `ToAnswerCard`, `SentCard` and `HistoryCard` in
  `src/features/requests`, fed by typed rows. A To answer card is one button that opens the request, with
  the full name, the check when earned, the day and, to a campus, the stop's effect or the pickup, and a
  late risk as a red line with the clock (from a campus, an invite says when the trip leaves); a Sent card (your ride request, a request to a driver) ends in Remove my request
  or Withdraw in red text, busy while the call runs; a History card is one line. Days and times are Beirut
  time. `AppButton` gains the `destructiveText` variant (07 §5.1's as-built row).
- B33 part 2 (the Requests screen, M13): `RequestsScreen`, a pure screen fed by typed rows: To answer,
  Sent and History in one list, each card's action routed with its id; skeleton rows on a first load, the
  error form with Try again, the one empty state with Find a ride when all three are empty, and an empty
  To answer or Sent with its own line. The "Couldn't refresh." strip over rows loaded earlier comes with
  the data layer.
- B33 part 3 (the confirmation sheet, 07 §5.10): `ConfirmSheet` in `src/ui`, a modal sheet from the
  bottom over the scrim with the title as a header, the body, the action over the outlined way out
  (filled or destructive, 56 dp); Cancel, the scrim, back and a swipe down keep, and nothing closes it
  while the action is busy; focus moves to the title. `@gorhom/bottom-sheet` 5.2.14, JavaScript only
  (ADR 0013), with `SheetHost` in the root layout.
- B33 part 4 (answering a request or an invite, M29): `RequestDetailScreen`, fed by typed props: who
  asks and what as one header with the check when earned, the day and campus, the stop and what it
  changes or the pickup range, a late risk as a red line with the clock, the note as a quote; Decline
  beside Accept in the bar (`ActionBar` gains an outlined action at its start); a late risk asks "Accept
  anyway?" in the `ConfirmSheet` first. The map, the price and the stale and closed states come later.
- B33 (the Requests cards, issue #212): a To answer card says where it goes ("Opens the request") and reads its
  day and minutes in full; the cards and M29 take their day and time from `lib/time.ts`, and the temporary
  `beirut.ts` is gone.
- B15 (part 3b, outbound calls): `@cousj/net`'s `safeFetch` (08 §15.5): an origin allowlist per call, HTTPS
  except a listed internal origin (OSRM on the Docker network), no redirect, a 5 s timeout, a 1 MiB cap, the
  expected content type only, and errors that never carry the path or the query; `_shared/traffic-provider.ts`
  with 04 §3.6.2's interface and `none` only.
- B34 (the Android channels, 05 §10.2 step 1): `notify-dispatch` names a channel on every push (Expo's
  `channelId`): requests and invites in `requests`; trip updates, actions needed and rating prompts in
  `trip_updates`; both reminders in `reminders`; messages in `messages`; account and staff notices in `account`;
  wallet pushes in X6's `wallet`. `pushChannel` (`supabase/functions/_shared/push-text.ts`) holds the map.
- B24 (How CoUSJ works, 05 M11 S0-88): once M06's Continue went through and the boot run lets the member
  home, Home opens with the "How CoUSJ works" sheet up, in `MandatorySheet` (`src/ui`), a modal sheet only its
  own button closes (the scrim, back and a swipe down do nothing); Got it closes it for good. The screen behind
  is hidden from the screen reader while it is up and focus moves to its title. The request is kept in memory:
  nothing is written to the phone (05 §7.6 is unchanged).
- B15 (part 3a, the ETA model): `private.plan_stop_times` and its twin `_shared/eta-model.ts` (04 §3.4): free-flow
  legs scaled by the time-of-day factor read in Asia/Beirut at each leg's start, long legs cut into 15-minute
  slices, a pickup never before its promise, the dwell at each passenger stop; the settings `eta.tod_factors`
  and `eta.long_leg_slice_s`; the golden cases ETA-1 to ETA-8 in one fixture, run in pgTAP and Deno.
- B38 (part 1a, the trip-day columns): trips and bookings get the times of the trip day (boarding, start, arrival,
  completion, at the pickup, boarded, absent, the driver reported as a no-show) and who marked the arrival, read by
  the same members as the rest of their row; `private.mark_verified` sets a member's ✓ Verified mark once, owner only.
- B38 (part 1b, the reliability marks): `reliability_events` records late cancellations and no-shows; each member
  reads only their own marks (others will see counts), never who settled one, and no client writes them.
- B38 (part 1c, the trip-day timeline): `arrival_events`, an append-only record of each trip-day tap with coarse
  evidence buckets and never a position, read by the driver, the booking's passenger and, for trip-level events,
  the trip's passengers.
- B38 (part 1d, the contests): `disputes`, where a no-show or a conflicting claim is contested within 24 h and
  staff decide; read by the opener, the member it is against and the booking's two sides, never staff's internal
  reason, and no client writes it.
- B38 (part 2a, the start of the trip day): the trip clock (boarding 15 minutes before the departure with a seat
  taken, in progress at the departure, lapsed with none and its pending requests expired), the driver's Start trip,
  « I'm here » (the passenger is told once) and the boarding mark, each tap kept on the trip-day timeline; a repeated
  tap changes nothing.
- B38 (part 2b, the no-shows and the contests): the driver's « Absent » from 5 minutes after the pickup and the
  passenger's "driver didn't come" from 15 minutes after it end the seat and leave a no-show mark the other side can
  contest within 24 hours; opposite claims on one seat go straight to staff; a contest can be withdrawn, and a window
  that closes with no contest confirms the mark. No money moves.
- B38 (part 2c, the arrival and the end of the trip): the driver's « Arrived » and « Dropped off », the passenger's
  « I've arrived safely » and the auto-close two hours after the planned arrival complete the seats on board (each
  passenger asked to confirm or contest) and arrive the trip; an arrival tapped earlier than the trip could get there
  asks for a confirmation and is kept with a flag. A day after the arrival, with nothing left open, the trip
  completes. The first completed ride, and the first drive in which someone rode, earn the Verified mark. The driver
  can interrupt a running trip: a breakdown, accident or emergency goes to staff, any other reason counts as the
  driver's late cancel. No money moves.
- The allowlisted lander (B02a, process): `/land` and its records count only the student's account, as OWNER on
  the personal repository or MEMBER on an organisation's (by login and account id), ready for the merge queue.
- B30: Home's "Where to?" card at rest (M11, `WhereToCard`): Where to? opens M22 and Offer a ride the publish
  flow. The map, the bell, the next ride and the attention line come later (B14b, the inbox, get_home).
- B24: the sign-in routes: `(auth)/welcome` (M02) runs the system-browser sign-in from the signed-out
  state (busy until the answer, cancelled, refused, offline or S-ERR with Try again) and `auth/callback` (M03)
  completes a callback the router receives, once, then goes where the boot gate says; neither keeps the splash
  up past the gate's 10 s limit. Signed out now shows M02 instead of M68.
- B38 pickup code (security-critical): each booking has a 4-digit code made by the server and shown only to its
  passenger (`get_pickup_code`); the driver types it at the pickup (`submit_pickup_code`, five tries). Only a seat
  boarded by code earns the "✓ Verified" mark, for its passenger and its driver; « Arrived », « I've arrived
  safely » and the auto-close no longer verify a seat nobody proved. « Absent » after the passenger's « I'm on
  board » opens a contest.
- B28 (part 3a, the typed calls): `listCampuses` (the active campuses by `sort`, the picker's columns only),
  `publishTrip` (one-off; no price, car, instant booking, notes or repeat is sent), `getTrip` (the driver's
  page) and `recordConsent` (a grant at the text version shown), each answer parsed by `@cousj/schemas`.
- B28 (part 3b, the last publish pages), fed by props: M20, the review ("3 of 3", the facts as rows, the
  visibility notice, Publish busy while it runs), M38, the live-location consent sheet (the published notice in
  full in a scrolling box, Share my location only once it has come, Not now records nothing) and M21, the
  Published page (Find passengers now and Add the return trip only where their screens exist). `ConfirmSheet`
  takes a content slot and a disabled action.
- B36 (part 4a, typed calls): `listMyTrips`, `getCancelTerms`, `cancelBooking`, `cancelTrip`, `updateTrip`,
  `getLastTripChange` and `acknowledgeTripChange` in `@cousj/api-client`, each answer parsed by `@cousj/schemas`.
- B15 (part 3c, trip-quote's database side, 03 §4.3): `public.begin_trip_quote`, the member's own call before a
  quote (an active member, the mode, an active campus, the direction, the pin inside the area, 30 a minute; it
  answers only the caller's id), and `svc.quote_context`, the function's read of the campus end, the settings, the
  holidays around the departure and the label of the driver's end; the settings `route.max_snap_m`,
  `route.min_distance_m`, `route.simplify_tolerance_m`, `route.osrm_dataset_version` and `limits.quotes_per_min`.
- B25 (push registration, part 2, the app's logic): `apps/mobile/src/lib/push.ts` creates Android's five core
  channels before any prompt (trip updates, requests, reminders and messages high; account default), registers
  at each boot only when notifications are already on (never a prompt of its own), asks just in time (channels,
  the phone's prompt unless denied for good, then the registration), fetches Expo's token afresh when the phone's
  token changes, and unregisters at sign-out, best effort under 3 s, after letting a registration on its way
  land (holding only the newest token); nothing registers while a sign-out runs, a second sign-out joins the
  first, and a registration still on its way when sign-out starts is aborted and its token unregistered inside the
  same 3 s. The native module is a port, so the adapter over expo-notifications and the wiring come with part 3.
  The token is held in memory only.
- B35 (part 1a, the chat tables): `conversations`, the 1:1 thread of one booking, and `messages`, text or a quick
  reply from a fixed list, read by the thread's two members only and by neither while a block separates them. A
  confirmed booking opens its thread, read-only a week after the trip's window (S0-126) and deleted 30 days after it; a
  cancellation makes it read-only 2 h later. Two members with a thread see each other's profile and card. The
  fixtures gain C1, Ccx and Cblk with their messages. Sending and reading come in later parts.
- B15 (part 3d, the `trip-quote` Edge Function, 03 §4.3): mode `publish` checks the member through
  `begin_trip_quote`, snaps and routes the pin with OSRM (2 s, one retry) or falls back to the straight-line
  estimate, plans the times with the ETA model and the holidays, and stores the quote; the errors `pin_off_road`
  and `route_too_short` with their English strings; `@cousj/api-client`'s `quotePublish` and `@cousj/schemas`'
  `parsePublishQuote` for the app.
- B31: the typed request calls (`createRideRequest`, `withdrawRideRequest`, idempotent by the caller's key) and
  `getTrip`'s requester page (`parseRequesterTrip`: the caller's own request, the trip's ends, the other riders' stops
  as the search shows them).
- B35 (part 1b, the chat topic): the `conversation:<id>` Realtime topic. Its two members join it (nobody else, and
  neither once a block separates them), and each new message sends `message.created` with the message's id alone,
  so the text is fetched under RLS and never travels on Realtime.
- B25 (push registration, part 3a, the native side; ADR 0014): the app depends on expo-notifications 57.0.25
  and expo-device 57.0.2. 08 §16.2 is amended with the student's yes: the guards also allow `POST_NOTIFICATIONS`
  and Firebase Cloud Messaging's `WAKE_LOCK`, `ACCESS_NETWORK_STATE` and c2dm `RECEIVE`; `app.config.ts`
  removes `RECEIVE_BOOT_COMPLETED` and ShortcutBadger's twenty badge permissions, and both guards still refuse
  them. The iOS privacy manifest declares the `DeviceID`; `aps-environment` is production in staging and
  production builds; `native-guard` refuses any iOS background mode.
- B28 (part 3c, the publish logic): M17's point comes back through `lib/pin-result.ts` (to 5 decimals); the
  publish quote is asked after 500 ms of quiet and belongs to its request only; Publish keeps one key across
  the consent, a new quote and a retry, opens M38 on `live_consent_required` and M08 on
  `driver_attestation_required`; `useActiveCampuses` in a new `campuses` feature, shared with M22.
- B28 (part 3d, the publish routes): `(app)/publish` (M16, M19, M20, M21) on one draft in memory, wired to
  `publish_trip` and `record_consent`; M21 replaces the stack, so back never reaches a second Publish; Done
  opens the trip and Add the return trip starts M16 from the campus. The quote waits for B15's client.
- B02a: the app is linked to the Expo project `@cousj/cousj` (`owner` and `extra.eas.projectId` in `app.config.ts`).
- B35 (part 2a, sending a message): `send_message` writes a line or a quick reply of the sender's side in one of
  their threads, once per `client_msg_id`, within 30 a minute per thread and 300 a day, until the thread turns
  read-only; the other member is told with a generic notification. A suspended member still reads their threads
  but cannot write; a banned member reads none.
- B35 (part 2b, reading the chat): `list_conversations` gives the member's threads for the Chats tab, open ones
  first and newest first, each with the other member, the trip, the last message and the unread count;
  `list_messages` pages one thread, newest first, and fetches what came after a Realtime signal;
  `mark_conversation_read` moves the member's read mark forward, never back. A suspended member still reads.
- B35 (part 2c, the community rules): a chat line holding a term of the moderators' word list
  (`moderation.denylist`, empty as shipped) is refused with a visible error and not stored; whole words only,
  whatever the case, the punctuation and the spacing.
- B35 (part 3a): the chat's typed calls and the conversation topic in `@cousj/api-client` and `@cousj/schemas`
  (`listConversations`, `listMessages`, `markConversationRead`, `sendMessage`, `subscribeConversation`).
- B25 (push registration, part 3, the app side): `lib/push-native.ts` is the PushPort over expo-notifications
  (no token on a simulator; iOS is never asked for the badge; the Expo project id comes from `extra.eas.projectId`)
  and the app's one registrar; the signed-in shell registers at each boot (`usePushRegistration`), and both
  interim sign-outs unregister the token first (05 §6.1 step 1). Suites that render the shell take a do-nothing
  registrar (`src/test/push-stub.ts`).
- B35 (part 3b): the Chats tab lists the member's chats (M14), open ones then past ones, refreshed when the tab
  comes back into focus.
- B33 (the request's quote numbers, issue #216): a request's detour, pickup and arrival estimates are no longer
  readable from the table by its passenger, since they are measured over the other riders' stops; only an insert
  quote the trip's driver asked for can be accepted.
- B35 (part 3c): the conversation screen (M42) opens at `/chat/<id>`: it reads the thread, shows new messages as they
  come, sends text and the trip-day quick replies with Retry for a failed send, marks the thread read, says
  "Reconnecting…" when the live line drops, and says why the server refused a message.
- B33 (part 2d, the cut line; doc item 19 (f)): `search_trips` returns a trip with riders' stops again, but its
  line only outside every stop circle (`private.stop_view`'s areas, in every visibility mode), as `route_parts`
  (encoded polylines in order, in place of `route`); the corridor, the detour, the fraction and the estimated pickup
  are measured on that cut line. A trip with a removed stop stays out of search. `20261216022000_b33_search_cut.sql`.
- B33 (the races, T-RACE-1 to 3): 14 live races of accept, decline, withdraw, publish and the minute tick run in
  `int:test`, among them twenty accepts at once on the last seat giving exactly one booking.
- B30: "Where to?" (M22) and the results (M23) wired to the server: the campuses and recent campuses, the point from
  the pin picker, one search per Search, the loading rows; the find session keeps the rows for the trip page and is
  dropped on sign-out. Post my request (M24) waits for B32, so the results draw no bar until then.
- B31: the request and withdraw hooks (10 s limit, one idempotency key per thing asked, one send per tap) and the
  ModalSheet that M27 opens in.
- B35 (part 3d): the conversation screen loads earlier messages from the top of the thread, shows "Read" with a
  double check once the other member has read my message, and holds messages sent without network as pending,
  sending them again by themselves, in order, when the connection comes back.
- B31: the trip page for a passenger (M26): Request a seat (M27, from the searched point, with a note), Request
  pending and Withdraw request, the driver's card (M35), and "This trip is no longer available." when it is gone.
- B28 (part 4, the trip page and the way in): `(app)/trip/[tripId]` reads `get_trip`; the driver sees M26's
  sheet (the day and campus, the time line and promise, the seats left, the requests waiting), anyone else B31's
  passenger page. My trips' empty state now offers Find a ride and Offer a ride.
- B36 (part 4b, the Trips tab): My trips shows the member's trips from the server, Upcoming for the next 31 days and
  Past for the last 30, filtered by Driving or Riding, each with its state (Open, On the way, Changed · review, You
  cancelled, and the rest of the status table); a trip still running stays in Upcoming, and the tab reads again when
  it comes back into view.
- B27 part 1a: `AppBottomSheet`, the map screens' three-height sheet with its handle button and the ActionBar
  pinned under it; CousjMap gains a camera handle (centre on a point, zoom kept inside 5 to 20) and tells the
  screen where the map came to rest.
- B26 (the support contact, for M67's Contact support): `parsePublicConfig` reads the public setting
  `support.contact_email` as `supportEmail`: one plain address or null (missing, empty, or any value that
  could add a recipient or a header to the `mailto:` link), never a reason to refuse the rest of the config.
- B25: a tapped push opens its screen once the boot lets an active member in, once per delivery, and marks its inbox row read; an unknown row opens the inbox.
- B36 (part 4c-1, Edit trip): the driver's trip page has Edit trip while the trip is scheduled; the page changes the
  seats (never below the seats booked) and the note, shows the time and the start as they are, says how many
  passengers will be told, and reloads the trip when another edit was made meanwhile.
- B26 (M67 Help & contact, `(public)/help`, reachable from every boot state): the questions first, each opening
  in place with its expanded state told to screen readers; Contact support and "Report a problem with the app"
  in 07 §5.1's ActionBar, opening the mail app to the public support address with the app version and a support
  code (environment, platform, short commit) and nothing about the member; while the address loads Contact
  support is busy, and with none (unset, not one plain address, a failed read, or 10 s without an answer) one
  line says the contact is not available. Back goes back, or to the start after a deep link.
- B27 part 1b: the M17 pin picker screen: a fixed centre pin, tap to recentre, zoom, the peek's place and drive
  time, the snapped and refused notices, the privacy tip, Use my location and Confirm this point. No coordinate is
  shown.
- B36 (part 4c-2, Cancel trip): the driver's trip page has Cancel trip, in red, while the trip is scheduled or
  boarding; the sheet shows the server's terms (how many passengers are notified and fully refunded, and on a late
  cancel the late line and a required reason), and the trip shows Cancelled afterwards.
- B39 (part 2, reports, 02 §6.7.2, 03 §4.9): `public.reports` with frozen server-built evidence (06 §9.3 v1),
  `create_report` and `list_my_reports`; a block, either way, never stops a report (the student, 15 Dec).
- B26: every error state with nothing loaded has "Get help", which opens Help & contact (M67): the inbox, the
  charter, the legal viewer, the Requests tab, the restricted page, search results and its Find page, the trip
  page and Edit trip, My trips, the person card, Profile and Edit profile (and its faculty list), the chat list and
  a conversation, the blocked members and My reports screens, and the sign-in page (the help page is public, so it
  opens signed out too).
- B39 (part 1, block, 03 §3.17, §4.9, DL-9): `block_user` makes the pair's threads read-only, cancels their
  pending requests and ends their shared future bookings as system cancellations (no fee, no mark, a neutral
  `booking.cancelled_by_system` notice, one `block.system_cancel` audit row each); `unblock_user`,
  `list_blocked_users` and `get_block_effects`; the setting `limits.blocks_per_day`.
- B13c (prep): the development and staging builds take the Firebase file for Android push from the EAS file variable `GOOGLE_SERVICES_JSON`; the file stays out of the repository.
- B25 (M43's route, `(app)/notifications`): the inbox under its bar (Back and the title), read with `useInbox`;
  opening it asks for the mark, sent once the page answers or when the inbox closes first; a tapped row opens
  where `notificationRoute` leads, M68 under the bar for a row that leads nowhere valid (Back, Android's too,
  returns to the rows); older pages load as the list nears its end, one at a time, never after a failure or past
  the last page; a failed read shows Try again and Get help. No campus code on the second line until a campus
  read exists, and a row's M32 or M40 sheet waits for B36 and B39 (its trip's page opens).
- B15: `public.begin_insert_quote`, the trip-quote function's own-token check before an insert quote (the request
  pending on a trip the caller drives, never across a block, a free seat, the shared 30-a-minute limit), and
  `svc.insert_quote_context`, the function's read of the trip, its live stops and legs, the request's pin and label,
  the campus end, the settings and the holidays.
- B34 (part 1, reminders, 03 §3.20, §6): `private.job_enqueue_reminders`, the T-60 and T-15 reminders for each
  confirmed passenger (at the pickup) and each driver with a confirmed seat (at the departure), sent only when due in
  the last 10 minutes and keyed by the due instant; the minute tick runs it after the request expiry.
- B36 (part 3c, one push per change): an operation that tells one member about several trips at once (a series edit,
  a bulk cancel) can now send that member one push, while the inbox still lists each trip.
- B15: `readInsertContext` in the trip-quote Edge Function, the checked read of `svc.insert_quote_context`'s answer
  (the trip, its live stops in order, the request's pin and label, the campus end, the settings and the holidays)
  that the insert computation will take.
- B30: Home's typed read. `parseHome` (@cousj/schemas) parses get_home's answer: the caller's first name, the next
  occurrence within 7 days (a trip driven or a seat held, as list_my_trips' row) and the counts of requests to
  answer, invites and trip changes; an unknown key is dropped and a malformed answer is null. `getHome`
  (@cousj/api-client) calls it. Home's screen uses it in a later part.
- B15: `public.begin_trip_quote` now takes the mode `pin` (the same caller, campus, direction, pin and limit checks),
  and `svc.pin_context` gives the trip-quote function the campus end, the label of the pin's area, `route.max_snap_m`
  and up to three nearby curated places (new setting `pin.nearby_places_radius_m`, 1,500 m); nothing is stored.
- B30: `Card` gains an outlined form (a 1 dp outlineVariant border, no shadow), `TripCard` a null seats count (no
  seats chip, the driver row reads "name, Verified"), `WhereToCard` takes children drawn above the Where to? field,
  and `useHome` reads `get_home` on each focus of Home (10 s limit, aborted when left). Home's screen uses them in
  the next part.
- B15: `insertQuote` in the trip-quote Edge Function, the driver's quote for accepting one pending request: the pin
  tried at every position between the trip's ends, the ETA chain with the existing promises, the winner, the detour,
  the promise check, the shifts and the straight-line fallback when OSRM is down.
- B39 (part 3a, screens, 05 M62, M62b, M63, M63b): `features/safety` holds the report sheet (two steps: the seven
  category rows, then an optional note and "Also block <name>"), My reports (status only: Received, Under review,
  Closed), the block sheet (names the shared trips that will be cancelled, no penalty) and Blocked members (full
  name, "Unblock <name>"). The screens take their data as props; typed calls, routes and the sheet host come next.
- B19: the RPC matrix's pseudo persona `<code>_aal1`, a staff persona whose session has not passed MFA (06 §4.5),
  and the error code `mfa_required` in design 03 §1.3.
- B32 (part 1a, 02 §6.4.1): the `passenger_requests` table of a passenger's request pin (one campus, one direction,
  one needed time), its enums `passenger_request_status` and `time_kind`, 02's keys, the owner-only read policy and
  no client write; the RPCs that post, cancel and read a pin follow in part 1b.
- B15: `POST {mode: "insert", request_id}` in the trip-quote Edge Function: the driver's quote for accepting one
  pending request, checked by `begin_insert_quote` with the member's token, computed on `svc.insert_quote_context`
  and stored through `svc.store_route_quote` with its detour, campus arrival, promise check and shifts.
- B30: Home shows what get_home reads. On top of the Where to? field: the attention line when something waits
  (requests to answer, invites, changed trips, joined by " · ", one 48 dp button to Requests, Trips or a list sheet)
  and the next ride in an outlined box (a booked seat: the title line and its trip card, the driver row opening the
  person card; a trip driven: one button with "Leaves" and the passengers line). Home's bell, a white round 48 dp
  button at the top end, opens the inbox (M43) and shows its unread count in the red badge ("Notifications, 3
  unread"); the count is read again each time Home regains focus.
- B19 part 1: the console's staff gate in the database: `private.require_staff` (a staff role in good standing and
  MFA), `admin_whoami`, `admin_session_start`, and the MFA check on the role RPCs.
- B18b part 4: the console's `DataTable` (keyset pages of 25 or 50) and `CampusFilter`, and the `--success` and
  `--warning` token variables.
- B15: the trip-quote Edge Function's pin module (`parsePin`, `pinCheck`): the pin picker's body check, OSRM's snap
  (`pin_off_road`), the drive between the pin and the campus in the trip's direction without geometry (or the
  straight-line estimate), and up to three nearby curated places with their drive times inside 3 s; OSRM's client
  gains `snap` and `drive`.
- B43: the Privacy centre page (M58, `/privacy`), as plain rows: "What CoUSJ keeps about you", then under "Your
  choices" Consents, Download my data, Privacy notice and the data-protection contact, then Delete my account in red,
  apart. The contact row opens the mail app at the public support address and shows only once an address is known. A
  suspended or banned member reaches the page too (05 §3.1). Consents, Download my data and Delete my account open
  their M59 to M61 paths, which show the not-found page until those parts land.
- B33 (part A, the insert quote in the app's client): `quoteInsert` in `@cousj/api-client` asks trip-quote's insert
  mode for one pending request, and `parseInsertQuote` in `@cousj/schemas` reads the answer (the detour, the new
  stop's and the campus times, the promise check, the route and the stops), refusing one that does not hold together.
- B19 part 2: the console's typed staff calls in `@cousj/api-client` (`adminWhoami`, `adminSessionStart`), their
  answers parsed by `@cousj/schemas` (`parseStaffWhoami`, `parseSessionStart`).
- B32 (part 1b, 03 PR-1): a passenger posts a request pin for one campus, one direction and one time
  (`create_passenger_request`), at most 5 open pins and 10 a day (the new staff setting `pin.max_created_per_day`).
- B15: `POST {mode: "pin", campus_id, direction, purpose, point}` in the trip-quote Edge Function: the pin picker's
  check of one point, through `begin_trip_quote` in mode `pin` with the member's token and `svc.pin_context` with the
  server key; it answers the snapped point, the drive to or from the campus and up to three nearby places, and
  stores nothing.
- B43: "What CoUSJ keeps about you" (`/privacy/what-we-keep`): each kind of data with how long it is kept, as plain
  text: the profile while the account exists, trips and bookings kept without the member's name after 12 months, chats
  read-only 7 days after the trip and deleted after 30 days unless a report holds them, and live position never stored.
- B32 (part 1b, 05 M13 and 03 PR-3): a passenger sees its open request pins (`list_my_passenger_requests`) or one
  pin (`get_passenger_request`) and removes an open one (`cancel_passenger_request`); anyone else gets not_found.
- B33 (part B1, the insert quote hook for M29): `useInsertQuote` asks trip-quote's insert mode once when M29 opens
  (10 s limit, an answer of an old or gone screen dropped, `retry()` after an error, `requote()` for a changed
  trip), and `quotedDetail` writes the quote's detour and arrival into the request M29 shows.
- B19 part 3: the console's auth storage: the session lives in the tab's memory without the provider's tokens, only
  the PKCE verifiers go to `sessionStorage`, and the console's Supabase client signs in with PKCE and shares no
  session with another tab.
- B18b part 3: `pnpm e2e:console`, Playwright with axe and a CSP listener on the built console served by the
  digest-pinned Caddy (`infra/caddy/console-local.Caddyfile`, :8088) against the local stack: the shell, a deep
  link, the menu under 1024 px, "Service unavailable" then Retry, no browser storage, every 06 §6.2 header and a
  nonce per response.
- B27 (part W, the pin check in the app's client): `quotePin` in `@cousj/api-client` asks trip-quote's pin mode
  about one point for the campus already picked, and `parsePinQuote` in `@cousj/schemas` reads the answer (the road
  point and how far it moved, the area's label, the drive to or from the campus, up to three nearby places),
  refusing one that does not hold together.
- B32 (part 1c, 03 PR-4): the minute tick expires an open request pin 15 minutes before its time, telling no one,
  and the "Where to?" recent campuses count the campus of each pin the member posted.
- B33 (part B2, M29 for the driver): `RequestAnswer` asks for the insert quote when M29 opens, shows the stop's
  detour and campus arrival from it, keeps Accept off until the quote is in, sends the quote's id with the accept,
  and after `route_changed` or `quote_expired` asks for a new one and says the trip changed.
- B32 (part 1d, 05 M17): the pin picker's Recent points include the member's own request pins, in any status, with
  the same rules as the others (one entry per point, latest label, newest first, at most three).
- B29 (part 1a, 02 §6.3.1): `public.trip_series`, the weekly rule a driver repeats (weekdays, one Beirut time, one
  direction), with the enum `series_status`, the status edges active ⇄ paused and → ended, and
  `private.rls_series_member` (the driver only until B37). Read through RLS only, never in search; no client write.
- B27 (part 2a, the pin route): M17 opens at `/pin`, checks the point under the pin through trip-quote's pin mode
  once the map has rested for 400 ms, shows the place and the drive or the refusal's words, and Confirm hands the
  road point back to the page that opened it.
- B33: `listRideRequests` and `getRideRequest` in `@cousj/api-client`, with `parseRideRequestList` and
  `parseRideRequest` in `@cousj/schemas`: the boxes of the Requests tab and one request for M29, each answer parsed
  before the app sees it.
- B39: the report category `charter` (the server accepts it; the app still sends `other` until a screen follow-up);
  design 02, 03, 05, 06 and 08 amended to match, and `list_my_reports` documented as carrying no outcome category.
- B27 (part W2c-1, the pin picker's lists in the app's client): `listPlaces(campusId)` and `getMyRecentPins()` in
  `@cousj/api-client` read the Common spots of a campus and the member's last points, and `parsePlaces` and
  `parseRecentPins` in `@cousj/schemas` parse the answers (a place's id, name, kind and point; a recent point's
  label, point and date last used; at most three recent points), dropping every other key.
- B33: `acceptRideRequest` and `declineRideRequest` in `@cousj/api-client`, with `parseRideRequestAccepted` and
  `parseRideRequestDeclined` in `@cousj/schemas`. Accept sends the request, the shown quote, the late-risk answer and
  a key, and no price; an expired request or an unavailable passenger is an outcome, `route_changed` and
  `quote_expired` are error codes.
- B33: the Requests tab reads To answer, Sent and History from `list_ride_requests` on focus, shows a failed read
  with Try again and Get help, and Withdraw on a request I sent takes it back.
- B27 (part 2b, "Use my location"): the pin picker's button reads one foreground position and centres the map on it,
  with the explainer first and the S-PERM sheet (Open settings) when the phone refuses; the "Approximate location"
  and "Turn on location services" notices.
- B29 (part 1b, 02 §6.3.2, §6.3.3): `public.trip_series_exceptions`, the dates a weekly series skipped or overrode
  (enum `series_exception_kind`, one row a date and kind), and `trips.series_id` and `trips.detached`, so an
  occurrence knows its series and a series edit skips a trip edited on its own. One occurrence a series a date,
  even a cancelled one. Read through RLS only (the driver for now); no client write.
- B27 (part 2b, M17 finished): the `location_pin` consent is recorded on the first location grant; the privacy tip
  opens in full the first 3 times for a purpose, then the "About this point" row; a failed check offers Try again;
  `returnTo`, when it is one of the app's own paths, is where Confirm goes; the picker opens on a confirmed point a
  caller held.
- B33: the request page `/request/<id>` reads the request, asks the insert quote, and lets the driver accept or
  decline; after an answer it leaves (an accept to the trip page, a decline to the Requests tab), and a request that
  is no longer open shows "This request is no longer open." with a way back. A card on the Requests tab opens it.
- B29 (part P2, the materialisation job): `private.job_materialise_series(p_now)` runs hourly at :05 and makes each active series' dates inside the 7-day horizon, with the series' route and its two stops (`private.copy_series_route`); a holiday of the series' campus or a date the driver already drives is recorded as `holiday_skip` or `conflict_skip` and told to the driver in-app; a series whose `ends_on` has passed ends, and a pause that has run out resumes.
- B38: parsers for the answers of the trip day's actions (`start_trip`, `signal_at_pickup`, `mark_boarded`, `get_pickup_code`, `submit_pickup_code`, `mark_absent`, `report_driver_no_show`); the typed calls follow.
- B38: `get_navigation_stops` (the driver's pending stops in route order, with coordinates, then the campus point or
  the driver's own end) and `get_trip_wrap_up` (per seat: the arrival, the no-show mark and a `late` key that
  B38c fills), database side only.
- B38: typed calls for the trip day's arrival in `@cousj/api-client` (`reportArrival`, `confirmArrival`), with their parsers in `@cousj/schemas`. The driver's arrival is a driver tap only (the geofence source and the evidence are B38c's); an answer for another trip, seat or booking than the one sent is refused as malformed.
- B27 (part 2b, the start point): with no point held by the caller, the pin picker moves the map to the newest of the
  member's own recent pins once they are read, unless the member has already moved the map; a failed or empty read
  changes nothing.
- B02a: `pnpm db:ready` (`tools/db/ready-to-land.ts`) renames the migrations a branch added to the next free versions above main's newest (`git mv`, after fetching `origin/main`), then prints the exact commands that regenerate the generated files (`db:reset`, `rls:gen`, `db:types`, the ERD, the private-helpers tests) and says CI will refuse the PR until they run. `--dry-run` only prints the plan.
- B109: the French member quick-start (`docs/ug/synthese.fr.md`): sign-in and first run, finding and requesting a ride,
  offering one, the trip day, safety and privacy, from the designs.
- B18b part 3: CI runs `pnpm e2e:console` as the last steps of the `db` job, on its local stack: Chromium on a pull
  request and in the merge queue, Chromium, Firefox and WebKit on the nightly. The browsers' cache is restored on every
  run and saved only on `main`.
- B26: Settings (M64): Notifications and Location with the phone's state and a way to its settings, the Navigation
  app choice (Google Maps, Waze, Other app on Android, or Ask each time; kept on this phone, the app's name only),
  Language as a read-only line, then Privacy notice and About.
- B27 (part 2c-2, the lists): the pin picker's sheet lists the campus's Common spots and the member's own Recent
  points under their headers, before "Use my location". A row moves the map to its point, as a tap does, and the point
  is then checked as for any move. A failed, malformed or empty read shows no section and the map still works.
- B38: `get_trip` returns the trip's day state: the trip's `boarding_at`, `started_at` and `arrived_at`; for the driver, one entry per seat (its status, pickup stop, `at_pickup_at`, `boarded_at` and the instants « I'm here » and « Absent » open); for a booked passenger, their own seat's `at_pickup_at`, `boarded_at` and the instant « Driver didn't come » opens. `parseDriverTrip` reads the new keys as optional.
- B38: Navigate (M37). The first time, a sheet "Navigate with" (Google Maps, Waze, and on Android Other app); after that the saved app opens at once with the stops it can take. Only coordinates leave the phone.
- B38: typed calls for the trip day's actions (`startTrip`, `signalAtPickup`, `markBoarded`, `getPickupCode`, `submitPickupCode`, `markAbsent`, `reportDriverNoShow`), each parsed with `@cousj/schemas`, ready for the Trip day screen (M36).
- B38: the driver's trip-day logic for M36, with no screen yet: which stop is next, when « I'm here » and « Absent » open (the server's instants), what the bar offers; the taps (Start trip, « I'm here », « Absent », Arrived) with one client event id each and the server's `too_early` shown with its opening time.
- B38: the route decoder for the trip-day map (an encoded polyline as map points, never an invented point) and the trip-day clock that moves every 30 seconds, with no screen yet.
- B38: typed reads `getNavigationStops` and `getTripWrapUp` in `@cousj/api-client`, with their parsers in `@cousj/schemas`. `late` is parsed as nullable (null until B38c); an answer for another trip than the one asked for is refused as malformed.
- B38: typed calls for ending a running trip and for contests in `@cousj/api-client` (`interruptTrip`, `openContest`, `withdrawContest`), with their parsers in `@cousj/schemas`. Contest subjects are the two the server takes today (`passenger_no_show`, `driver_no_show`); `late_arrival` (B38c) and `payment` (X6) come with their steps. An empty note is sent as null; an answer for another trip, booking or dispute than the one sent is refused as malformed.
- B38a: the position rules of the driver's live sharing (the 4-decimal and 10 m rounding, the 5 s, 20 m and 30 s
  throttle, the start-zone mask with no coordinates) and `openLiveChannel`, which sends a position as a Broadcast on
  the private `live:<session>` topic. Not used by the app yet; the task that calls them is part 1b.
- B38a (part 1, 02 §6.10.1, 03 §3.16): `public.live_sessions`, the metadata of the driver's live share (start, stop,
  reason; never a position), the enum `live_end_reason`, `trips.driver_started_at`, the policy helper
  `private.rls_can_watch_live`, and the RPCs `start_live_session` and `stop_live_session`. The kill switch
  `features.live_location` is still off, so nothing starts yet.
- B38a (part 2, EB1; 02 §5.3, §7.2; 03 §3.16, §6; 08 §6.8, L-3): the `live:<session id>` Realtime topic. The
  `live:` branch of `realtime_select` lets the session's driver and its confirmed or boarded passengers join while
  the session is active, and `realtime_insert` lets only the driver send on it. `private.job_stop_expired_live_sessions`
  ends a session past its `expires_at` with the cap, and `trip-tick` runs it. Positions are still never stored. The
  stops from arrival, cancel and interrupt and the start tap are the next part's.
- B39: a suspended member may report (a banned one, one being deleted and one still in first run may not); design 02,
  03 and 08 amended to match.
- B40: the moderation tables, `moderation_actions` (append-only; the member reads the actions against them without the
  reason or the moderator) and the system-only `private.banned_subjects`.
- B40: `adminGetReport` in `@cousj/api-client` and `parseReportDetail` in `@cousj/schemas`: one report with its
  evidence snapshot, the target's history and the related reports, parsed before a page uses it. A coordinate, the
  photo path or any key the server adds later never reaches a page.
- B40: the console's two report reads, `admin_list_reports` (the queue: filtered, escalated first then oldest first, a
  keyset cursor, a limit capped at 100) and `admin_get_report` (the evidence snapshot as filed, the target's history,
  one `report.view` audit row per call).
- B40 (part 2, first half): `admin_assign_report` (take, assign, release) and `admin_dismiss_report`. Each writes one
  audit row, refuses the report's target (`self_action_forbidden`) and its other parties (`involved_party`, a new
  code), and moves the report only along 02's `report_status` edges. Dismissing tells the reporter (`report.closed`).
  The audit catalogue already names the four report triage actions.
- B41 part 2: `admin_list_staff()`, the Staff page's list (06 §9.6): every member who holds a staff role, with the roles
  and who granted them and when, the last console sign-in and whether MFA is enrolled. Admin only; no e-mail.
- B41 part 2: granting an admin tells every other admin in good standing (`staff.admin_granted`).
- B41 part 1: the database reads of the console's users page: `admin_search_users` (an exact e-mail or a name fragment
  of three or more characters, at most 20 rows, 30 calls in 10 minutes, audited with the result ids) and
  `admin_get_user` (the member detail, audited; the e-mail for an admin only; the staff-only date of the Verified mark).
- B42 (part 3c, 06 §9.4 Detail): the console's contest page at `/contests/:id`: the contest, its two parties, the
  reason and note, whether « I'm here » came before « Absent », the timeline of the booking with each event's source
  and time and the evidence as its three buckets (never a coordinate), each party's 12-month history, the related
  contests and, once decided, the decision with who took it and the staff reason.
- B42 (part 3b, 06 §9.4): the console's Contests page at `/contests`: the queue of contested marks, oldest first,
  with the filters subject, status (open by default) and decision, the two parties, the trip date, the status and
  the overdue badge, and a link to each contest.
- B42 (part 3a, 06 §9.4): the console's two typed contest reads, `adminListDisputes` and `adminGetDispute`, with their
  parsers, and `ConsoleClientProvider` and `useConsoleClient`, so a console page calls the server only through the one
  client. A malformed answer is the `unknown` error; the contest's evidence keeps only its three buckets.
- B42 (part 1, 06 §9.4): `admin_list_disputes` (the contests queue: filters subject, status and decision, keyset pages
  of at most 50, oldest first, an overdue flag) and `admin_get_dispute` (one contest with its timeline, whether
  « I'm here » came before « Absent », the parties' 12-month history and the related contests on the booking). A
  moderator or an admin with MFA only. The detail is audited as `dispute.view`. No e-mail, member role or coordinate in
  either answer: the evidence keeps only its three buckets.
- B42 (part 2, 06 §9.4): `admin_resolve_dispute`. A moderator or an admin with MFA decides an open contest with a
  reason. The decision, the booking's final state (BK-14) and each pending mark are fixed together; a completion
  records the passenger's Verified milestone (DL-19's pickup-code rule); both members get `contest.resolved`; one
  `dispute.resolve` audit row; idempotent on the client request id. A staff member who is a party never decides.
- B43 part a: `list_my_consents()`, the caller's consents for the Consents page (each purpose's latest state and
  version beside its current version), its typed read `listMyConsents`, and `withdrawConsent` for the page's
  withdrawals.
- B43 part b2: the Consents page (M59, `/privacy/consents`): each consent in the server's order with its state; the
  charter and the notice open their text, location for pins and live location are withdrawn after a sheet that says
  what it costs, and the other rows open the phone's settings.
- B47 (part core-invariants): `private.job_core_invariants(p_now)` runs nightly at 02:15 UTC and checks each trip's seat counter against its live bookings, that every live booking keeps a pending stop, and that no live booking sits on a cancelled or lapsed trip. It changes no data. Each kind of drift raises one `staff.core_invariants_red` alert per active admin per Beirut day, carrying the check and the row count only.
- B106: the French « Synthèse » of the Security & Privacy Dossier (`docs/sd/synthese.fr.md`): what the dossier proves,
  the principles, each measure with its state (built, in progress or planned, from the repository on Thu 17 Dec 2026),
  the target standards, personal-data protection, the accepted residual risks and what the summary does not claim (no
  device or iOS behaviour, no penetration test yet, no hosting provider). It is checked again against the finished
  dossier at sign-off.
- B105: the French « Synthèse » of the technical documentation (`docs/td/synthese.fr.md`): what CoUSJ is, the version 1
  scope, the architecture, the security and privacy measures, the extras and where the project stands on Thu 17 Dec
  2026, with no device or iOS claim. It is checked again against the finished TD at sign-off.
- B38a (part 2, EB2; 03 §3.16, §4.7 TR-3, T-START-1; 08 L-5, PT-LIVE-04): live sharing now ends by every stop rule. The
  driver's « Arrived » or the geofence ends it with `campus_reached`, the last drop-off (a list, or the passenger's
  « I've arrived safely ») with `last_dropoff`, an interrupt or any cancel with `trip_cancelled`, a completion with
  `trip_completed`. A seat that leaves the live set, or a block between the driver and a passenger, ends it with
  `roster_changed` so the driver's app can start a new session on a new topic. Turning `features.live_location` off
  ends every session with `switched_off`. `start_trip` sets `driver_started_at` once and sends `trip.started` once,
  also on a trip the clock started.
- B40 (part 2, second half): `admin_escalate_report` (in_review to escalated, every admin who is no party is told
  `staff.report_escalated`) and `admin_reopen_report` (an admin brings an actioned or dismissed report back; one that
  was escalated before it closed returns as escalated). Each writes one audit row and refuses the report's target
  and its other parties.
- B42 (part 4a, 06 §9.4 Decision): `adminResolveDispute` in `@cousj/api-client` and its parser in `@cousj/schemas`;
  `admin_get_dispute`'s `pending_marks` is parsed (the mark's id and trip role only); the console's `decide.ts` holds
  the rules the panel builds its call from (the decisions a subject allows, the booking's end states, and which pending
  mark each decision confirms or voids).
- B29 (part P3a, repeat checks): `private.check_repeat` and `private.repeat_date` check a weekly repeat's weekdays, local times, dates and holiday flag, with the first refusal named `repeat.<key>`; nothing calls them yet.
- B40: `adminListReports` and `reportFilterArgs` in `@cousj/api-client` and `parseReportList` in `@cousj/schemas`: one
  page of the report queue with its filters (the default status set, escalation, category, source, assignee) and its
  cursor, parsed before a page uses it. A key the server adds later (an e-mail, a coordinate) never reaches a page.
- B38a (part 3, EB3; 03 §3.16, §3.20, §6): starting a live session now tells each passenger with a live seat, in the
  app, that the driver is sharing (`live.started`). A repeat start tells nobody again, and a new session after a stale
  one tells once more. The nightly core check also reports a live session still open more than five minutes past its
  end time.
- B38a: expo-location and expo-task-manager 57.0.24, the foreground-only location config (Android foreground
  service on, no background location, no iOS background mode) and the driver's readiness check.
- B38: Trip day for the driver (M36, `trip/[tripId]/day`): the route on the map under the three-height sheet; the peek shows the next stop only, with « I'm here » (open from the pickup − 15 min) and « Absent » (greyed as "Absent · 07:51" until its time); half lists the other stops and the campus with its planned arrival and promise; the bar holds Start trip, then Navigate with Arrived. The server's `too_early` shows with its opening time, and an early Arrived asks before it is recorded.
- B40: the console's Reports queue at `/reports`: five filters kept in the address, the columns of 06 §9.3 and paging,
  read through `adminListReports` in `@cousj/api-client` and `parseReportList` in `@cousj/schemas`. Read only: the detail
  page, the triage and the sanction buttons come in later parts.
- B23: the demo seed now holds the rides its scenes need: 13 seats (7 upcoming, 6 completed, each with its request, pickup stop and chat of 3 to 5 messages), 6 pending requests made through `create_ride_request`, and the demo profile with its short windows; the CSH trip of DS-06 now leaves Kaslik exit on a Wednesday.
- B02a: `pnpm db:ready` reads the migration versions the other open pull requests add, with read-only `gh api` calls, and renames the branch's migrations above main's newest and all of those, so two open PRs no longer pick the same version. Without `gh` (or with `--no-gh`) it says so and goes on with main's versions only. A pull request from a fork, a version that is not a real timestamp and a version more than a year past main are ignored, and it says how many.
- B42 (part 4, 06 §9.4 Decision): an open contest at `/contests/:id` has a Decide panel beside it. A moderator or an
  admin picks one of the decisions the subject allows (uphold or void for a no-show, an interrupted trip or a late
  arrival; the two claims or both void for conflicting no-shows), the booking's end state when the decision leaves a
  choice, and confirms in the reason dialog with a reason and an optional message to both members. The call sends the
  contest's pending marks, each confirmed or voided by the decision, and no amount (no money before X6). A refused
  decision keeps the dialog and its text, and a retry replays the same request.
- B29 (part P3b, publish a repeat): `publish_trip` takes a weekly repeat: it stores the series with the quote's base route, makes the dates inside the horizon at once and returns `{series_id, trip_ids, first_departure_at}`.
- B38a (02 §7.1; 03 TR-3, T-START-1): the trip page of the driver and of a booked passenger, and Home's next ride,
  now say when the driver tapped Start trip, or nothing until they do. The app can then show "Ride hasn't started yet".
- B38a: the driver's live-location task. It starts and stops the foreground location updates and sends each due
  position on the private `live:<session>` topic, rounded as 04 §5.4 says, hidden inside the start zone, and
  never stored or logged. Not wired into Start trip yet; the move to a new topic (`roster_changed`) is the next part.
- B38b: the logic of `eta-live` (the request's shape, the driver and active-session gate, the stops to route) and OSRM's `legs` call, ahead of the function's HTTP shell.
- B02a: `pnpm db:ready` now finishes the job. After the renames it updates a note the branch added (every mention of the old migration name, its Source cell included; a note already on main is never touched), then, with the local stack up and the branch current with main, runs `db:reset`, `rls:gen`, `db:types`, the ERD and the private-helpers tests in order and stops at the first failure; otherwise it prints those commands. It lists the tracked files that still name an old migration name, and ends with what is left to commit, the generated files marked. It still never commits, pushes, merges or posts.
- B25: the Requests tab shows the number of requests and invites to answer, and the Chats tab the number of
  conversations with unread messages, in the red count badge ("9+" above 9, read with the tab: "Requests, 2 to
  answer"). They come from reads the two tabs already make, so there is no new server call.
- B38: the booked passenger's trip day, as logic: the pickup and the promise, the ride status line, I'm on board, Driver didn't come (open from the server's instant), I've arrived (from the departure while the trip runs) and the quick replies (from T−60 until the ride is over), each tap one write with its own event id. The screen follows in part B.
- B29: the typed client publishes a weekly repeat (`publishSeries`); a published answer may hold a series with no trip yet.
- B32 (part 2, finding pins): a driver sees the open pins along a scheduled trip, as approximate areas with the passenger's name, the needed time and the note; never the exact point.
- B30: a route map behind the trip page (M26, driver, pending request and prospect) and behind the search results (M23), drawn from the trip the screen already holds.
- B39: `createReport`, `listMyReports`, `blockUser` and `unblockUser` in `@cousj/api-client`, with their answers parsed by `parseReportCreated`, `parseMyReports`, `parseUserBlocked` and `parseUserUnblocked` in `@cousj/schemas`. The report enums are the ones `admin-reports.ts` already holds (B40, `charter` included); only `REPORT_TARGET_KINDS` is new.
- B38: a booked passenger now stays on the trip day instead of the trip page. The peek holds the pickup range and the driver's promise (or "Leaves CST 17:30" from a campus), the driver and the ride status ("Ride hasn't started yet", "On the way · live"); the sheet holds my pickup, I'm on board, Driver didn't come (greyed with the server's time until it opens) and the quick replies; the bar is I've arrived once it opens, else Message the driver.
- B23: the demo seed now holds six weekly series (Karim's S1, Tuesday to Friday at 07:25 to CST, and his 17:30 return, then CSM, CFDSS, CIS and CLS), made by `private.job_materialise_series` at the reset instant; the live-location consent of every seeded driver; two absent passengers (Léa Azar's confirmed no-show on T4, and one contested through `open_contest`, so the console's contests page has its dispute); and four reports filed through `create_report` (one open about cash, Maya's RP1 and another in review for Lina Fares, one dismissed).
- B38c (part 1; 03 §3.10, 04 §6.3, T-LATE-1 to 6): a to_campus trip's arrival is now measured against the driver's promise.
  The trip and each seat the driver's « Arrived » completed carry `late_by_s`, the trip a `late_status` (`on_time` up to 300 s,
  `half` up to 900 s, `full` above, `not_measured` for a passenger's tap or an auto-close). A late trip gets one pending
  `late_arrival` mark for the driver, open to contest for 24 h, and `late_arrival.marked` reaches each passenger on board.
  `get_trip_wrap_up` fills `late` (`minutes`, `mark`, `contest_until`). No money moves (X6).
- B29: "Every week" in Offer a ride: the driver repeats a trip on its weekday, holidays skipped, and the published page says "then every Monday".
- B18b: the console's carried checks. Design 06 R-2 has its Semgrep rule, `console-table-write`, with fixtures that run in the Semgrep gate; the logical-class lint reads class strings in `cva`, `cn`, `clsx`, `twMerge` and class constants; the Lucide names of the icon map are checked against `lucide-react` (`LUCIDE_UNCHECKED` is gone).
- B13c: runbook `docs/runbooks/push-credentials.md` (where the Firebase file, the FCM key and the two Expo tokens go).
- B39: `getBlockEffects` (the shared upcoming trips a block would end) and `listBlockedUsers` (the members the caller has blocked) in `@cousj/api-client`, with their answers parsed by `parseBlockEffects` and `parseBlockedUsers` in `@cousj/schemas`.
- B40 (part 3, first half): a moderator can preview a warning, a suspension or a ban's consequences and apply a
  warning. It writes one action row and one audit row, closes the reports it names as actioned (all in review or
  escalated, about the member, none involving the actor) and tells the member and the reporters. Suspensions and bans
  answer `not_available` for now.
- B16b: after a release's smoke test passes, `deploy.sh` installs that release's host scripts into a new folder under
  `/opt/cousj/bin-releases`, swaps `/opt/cousj/bin` to it with one rename and installs the systemd units of
  `infra/systemd` that the release has (the units themselves come in the next part), so nothing on the host needs
  the student's hands after the first copy. A file outside the allowlists, a link, a syntax error or a lone unit
  refuses the deploy before anything changes; a later failure puts the previous scripts and units back.
- B16a part 4: `ops-health`, the watchdog's status endpoint behind its header token, with `svc.ops_health` (the compose and `smoke.sh` wiring follows as part 4b).
- B16a part 4b: the functions container gets `APP_ENV` and `COUSJ_RELEASE`, so `ops-health` reports the environment and the commit that runs; `smoke.sh` checks after each deploy that `ops-health` refuses a call without its token and, with it, reports this release and a database that answers.
- B16b: `infra/systemd` holds `cousj-dns-update` (every 5 minutes), `cousj-backup` (00:30 UTC, `TimeoutStartSec=3h`)
  and `cousj-restore-drill` (the 1st of each month, 05:00 UTC); `deploy.sh` installs a pair once its script is in the
  release. `infra/systemd/**` is labelled security-critical.
- B16a: `infra/scripts/env-assemble.sh` fills `/opt/cousj/.env` in one command: the plain staging values of
  `infra/compose/staging.plain.env`, fresh random secrets and the Supabase key set. It prints no value and leaves
  only `DUCKDNS_TOKEN`, `EXPO_ACCESS_TOKEN` and `ACME_EMAIL` for the student to type.
- B17 (part 1): `infra/scripts/backup.sh` takes encrypted restic snapshots of the staging database and storage files to the student's Azure Blob storage (`docs/runbooks/backups.md`, ADR 0021). `RESTIC_REPOSITORY`, `RESTIC_PASSWORD`, `AZURE_ACCOUNT_NAME`, `AZURE_ACCOUNT_SAS` (a container SAS, preferred) and `AZURE_ACCOUNT_KEY` (fallback) join `infra/compose/.env.example`; `gen-secrets.sh` prints a restic password.
- B18c: `deploy.sh` builds the console on the host (a pinned `node` image in `images.lock`, memory and heap capped, no host value, before the stack restarts) and installs it after the smoke test with a saved previous copy; `deploy.sh console-rollback` swaps back.
- B38: `get_trip` names the rider on each of the driver's seats (full name and the verified mark, as every member read
  shows a member), and the trip-day peek shows it under the next stop.
- B46 (06 §9.2, database): `admin_overview(p_campus_id)`, the counts for the Overview's "Needs you" list, its
  "Campuses this week" table and the sidebar's count badges: reports (open and unassigned, assigned to me, escalated,
  oldest open, overdue, and the queue's size for the sidebar badge), contests (open, overdue) and, per active campus, the trips of the next 7 days, their booked
  seats and the open passenger pins. All campuses, or one. A moderator or an admin with MFA only. Counts and campus
  labels only: no id of a person, a report or a contest, no name, e-mail or coordinate. Not audited.
- B13c: runbook `docs/runbooks/eas-keystores.md` (one `eas credentials` run for `app.cousj.dev` and one for `app.cousj.staging`, with a pinned `eas-cli`).
- B14b: the map chip helper's pure side, with the chip ids, sizes, cluster text and image cache the native drawing will use.
- B46 (06 §9.2, console): the Overview page at `/`. A "Needs you" list with one row per non-zero queue item (overdue reports and contests first, in red text with a red disc, then reports, then contests), each linking to its list with the matching filter, and how old the oldest report in the queue is. Then "Campuses this week" as a table (trips in the next 7 days, booked seats, open passenger pins; a campus with 0 stays listed). A campus filter, the counts read again every 60 s while the tab is visible. Typed `adminOverview` call and `parseAdminOverview` parser.
- B16a: `infra/scripts/bootstrap-host.sh --deploy-key-file PATH --admin-key-file PATH`, one idempotent root script for the Google Cloud staging host's packages, accounts, SSH settings, deploy key, layout and `/proc` mounted with `hidepid=2` and a DuckDNS timer (every 5 minutes); `docs/runbooks/staging-host.md` now says "run the script".
- B40 (part 3, second half): a moderator can suspend a member for 7 or 30 days. It cancels the member's trips and seats
  that depart before the end (by the system, no fee, no mark), withdraws their pending requests and pins, pauses their
  series, ends the live sharing of a trip that goes on, and tells the member, their passengers and the reporters.
  A moderator can lift a suspension early. Ban is not available yet, and the job that returns an account to active when a
  suspension ends comes in the next part.
- B40 (part 3, last piece): a suspension now ends by itself. `moderation-expiry`, every five minutes, returns an account
  to active when its suspension ends (or keeps it suspended for the later one that remains) and tells the member once.
- B17 (part 2): `infra/scripts/restore.sh` restores a snapshot into a scratch database (`--live` replaces the live database after a typed phrase and a dump of it); `infra/scripts/restore-drill.sh` restores the latest snapshot, checks migrations and row-count ranges against the manifest, and drops the scratch database whatever happens. The runbook `docs/runbooks/backups.md` has the drill step and a "Restoring" section.
- B40 (L1): a moderator or admin can no longer warn, suspend or lift a suspension on a member they filed a report about in the
  last 90 days or shared a trip with in the last 30 days (or share one still to come). Another staff member acts instead.
- B17: `infra/scripts/restore.sh <snapshot> --storage` unpacks the storage files of a snapshot into a new folder beside the live one; with `--live` and a typed phrase it swaps the folder in and keeps the old one. The snapshot's roles file is copied aside, never applied. The runbook `docs/runbooks/backups.md` says how.
- B40 (06 §9.3, console): the report page `/reports/:id`. It shows the report (status, source, age, the reported member, the
  reporter, the assignee, the reporter's text and, once closed, the reason), the evidence snapshot as filed (the trip with
  its stop labels, the captured messages as bubbles, the request note), the reported member's history with each sanction
  and the related reports. Member-written text is plain text. No coordinate is shown.
- B40 (part 3): an admin can ban a member. It cancels every future trip and seat, withdraws their requests and pins, ends their repeating trips for good, removes any staff role, keeps a keyed hash of their identity so a deleted account cannot be recreated, and tells the member. Banning needs a fresh sign-in (10 minutes). A moderator can still preview what a ban would cancel.
- B33: M29 shows a map above the answer: the driver's current route with its start and the campus, the route through
  the new stop dashed once the insert quote is in, and the requester's exact point.
- B52: DG chapter 02 (server preparation: the host's needs, the two accounts, the bootstrap, the audit and the hardening table) and chapter 09 (backups and restore: what is saved, encryption and retention, the three scripts, the targets, restoring and what to do after). Drafts: the figures that need a real run are marked UNVERIFIED and wait for B108's rehearsal.
- B16b: `deploy-staging` deploys `main`'s head to the staging host after every push to `main` (every landing is one)
  or on a manual dispatch, once the student turns `STAGING_DEPLOY` on; the host's `deploy.sh` checks, smoke-tests and
  rolls back, and the job log shows the smoke test's PASS lines.
- B40 (06 §9.3, console): `adminAssignReport` (take, or release with a null assignee), `adminDismissReport`,
  `adminEscalateReport` and `adminReopenReport` in `@cousj/api-client`, and `parseReportAction` in `@cousj/schemas`
  for the report as the action left it. No page calls them yet; the report page's controls follow.
- B40 (06 §9.3, console): the typed calls the sanctions page needs, in `@cousj/api-client` with their parsers in
  `@cousj/schemas`: member search, member read, sanction preview, warn or suspend, and lift. Each answer is parsed; a
  malformed one is the `unknown` error, and a key the page does not name (an e-mail, a staff role) is dropped.
- B38 (05 M36, §8): the trip day refreshes without a pull. While it is in view, the driver's and the booked passenger's day join the trip's private topic and read the trip again on each change (a booking, a cancel, an edit, a start, an arrival), each time the topic joins (a change between the first read and the join is never sent), and when the screen comes back into view. Typed `subscribeTrip` call and `parseTripTopicUpdated` parser.
- B38a: the driver's sharing task can move to a new session's topic (`switchLiveTopic`) when a passenger leaves the roster, keeping the updates, the start zone and the message count.
- B40 (part 5): an admin can lift a ban. The member's account is active again (or stays suspended while an older suspension still runs), their identity can sign in again, and they are told. Trips, seats, repeating trips and staff roles that the ban ended do not come back. Lifting a ban needs a fresh sign-in (10 minutes).
- B13c: the `push-test` workflow (manual, `main` only, `staging` environment) asks the staging host for one test push
  to a fictitious Keycloak persona the phone is signed in as, with no login to the server; `deploy.sh` takes the
  request `push-test <persona> <run>` from a fixed list and queues one `request.created` event.
- B30: Home shows a map of the USJ campuses behind the "Where to?" card; a tap on a campus pin opens "Where to?" with that campus chosen.
- B52: DG chapter 03 (secrets and configuration: the four classes, the environment file and its strict format, `env-assemble.sh` and `gen-secrets.sh`, what `preflight.sh` refuses, what a deployment does with the file, the values kept elsewhere), chapter 06a (first deployment: the steps of `deploy.sh`, the smoke checks, the first administrator) and chapter 06b (routine release: the rules, the operator's checklist, the parts of a release, the settings that steer the app, the tagged release). Drafts: lines that need a real run are marked UNVERIFIED and wait for B108's rehearsal.
- B17 (part 2): the `uptime-probe` watchdog: a GitHub Actions run every two hours that probes the staging hosts' health, reads each certificate's end date (fail under 14 days) and, once switched on, `ops-health`; a failed run is the alert. It is skipped while `STAGING_DEPLOY` is not `on`. The student's steps are in `docs/runbooks/uptime-probe.md`.
- B40 (part 6): the member detail the console reads now says which sanction stands against the member (a ban, or the running suspension that ends last), so staff can lift it from the detail page.
- B40 (06 §9.3, console): the page `/sanctions`. A moderator finds a member by name or e-mail address (or arrives with
  `?user=` and `?report=`), reads the account and the ladder's suggested step, and previews what a warning or a 7 or
  30 day suspension would do. Nothing is written yet.
- B40 (06 §9.3, console): on the report page, a moderator or an admin takes an open report and releases one they hold
  (an admin releases anyone's). The Decide panel in the right-hand column offers Dismiss or Escalate on an in-review
  report, Dismiss on an escalated one (admins) and Reopen on a closed one (admins), each with a reason of 10 to 500
  characters. The page offers only what the server would take, shows the server's refusal and keeps the reason.
- B40 (06 §9.3, console): on `/sanctions` a moderator warns or suspends the member for 7 or 30 days with a reason (10 to
  500 characters) and an optional message; the reports named in the address are closed by the step. A suspended member
  has a "Lift this suspension" button for the suspension that stands now. Each step shows what it did.
- B52: DG chapter 08 (mobile builds and store publication: the three apps and their identifiers, the EAS profiles, building the staging app, push and the documented switch to direct FCM and APNs, Android and iOS builds without EAS under USJ's accounts, what each store asks) and chapter 10 (monitoring and alerting: the health addresses, `ops-health` and what it does not check yet, the watchdog probe, who gets the alert, logs, the routine). Drafts: lines that need a real run are marked UNVERIFIED and wait for B108's rehearsal.
- B15: `deploy.sh mapdata tiles <yyyymmdd> <sha256>` installs the map tiles archive, glyphs and sprite that a tiles
  build writes, sent as one tar on standard input over the deploy SSH key. The host keeps no registry login, token or
  download tool. Only the exact names of a tiles build for that date are accepted, as a complete set, with the digest
  asked for and under 256 MiB; a link, a device, an absolute or `..` name, a repeated, missing or extra member, a
  compressed tar or a bad PMTiles header is refused before the served folder changes. This archive, the one the previous run installed and the newest other one stay; a sparse member, or the same date with other bytes, is refused.
- B33: a booked passenger can join the trip's realtime topic and read the trip's stops and its trip-level disputes, unless a block with the driver or their account state stops it.
- B16a: `pnpm images-arch`, a CI check that every pinned container image lists linux/amd64 and linux/arm64, so the
  staging stack can run on an Oracle Ampere A1 host.
- B38 (05 M26, §8): the trip's page refreshes without a pull. For the trip's driver and a booked passenger it joins the trip's private topic while in view and reads the trip again on each change, each time the topic joins and when it comes back into view, as the trip day does.
- B52: user guide chapters 01 (sign-in, first run, before you drive), 02 (as a passenger), 03 (as a driver) and 04 (on the trip day), each with a status box that says what is built on `main` and what is not.
- B17: `ops-health` now reports `backup_age_h`, `disk_used_pct` and `osrm` instead of `null`. `backup.sh` leaves `backup_ok` and `disk` in `$COUSJ_DATA_DIR/status`, which the functions container mounts read-only; a backup older than 26 hours, a disk above 80 %, or an OSRM that does not answer turns `ok` false (the new booleans `backup_fresh` and `disk_ok` let the watchdog's alert name the check). `docs/runbooks/backups.md` and the DG monitoring chapter say how to read it.
- B38a: `startLiveSession` (start_live_session under the caller's signal) and `subscribeLiveRestart` (the driver's own topic, live.restart only), with their two parsers. The app's side follows in the next part.
- B38: the trip's live channel now tells the driver's and the passengers' apps when a seat is booked, boarded, cancelled or dropped off, so the trip page can read the trip again without a pull. The message carries the trip's id and nothing else.
- B38a: the driver's app follows a roster change. It hears `live.restart` on the driver's own topic, starts a new session and moves the sharing task to the new topic; any failure stops sharing.
- B52: user guide chapters 05 (safety and privacy), 06 (extras) and 09 (FAQ), each with a status box that says what is built on `main` and what is not.
- B41: the console's Staff page lists every staff member with their roles, who granted them, last sign-in and MFA state.
- B52: DG chapter 04 (TLS: the five public names, what Caddy does on every site, getting Let's Encrypt certificates on the DuckDNS staging name, the production choice between ACME and STI's HARICA certificates), chapter 05 (identity: Keycloak on staging, the sign-in rules, STI's numbered registration request, the switch to USJ's Entra with no code change, "never change the production client ID") and chapter 07 (the console and the static pages: how a deployment builds and installs the console, `console-rollback`, `app.staff_mfa_required`, the first administrator, the `www` pages). Drafts: lines that need a real run are marked UNVERIFIED, and the design wishes the repository does not meet yet are marked NOT BUILT. They wait for B108's rehearsal.
- B38a: `beginLiveSharing` and `endLiveSharing`, the driver's sharing from the Start trip tap: readiness checks, a live session, the sharing task, the restart listener, a stop at the session's time limit and a stop when the trip is over. The restart listener can tell its caller about a switch or a stop. Not yet connected to Start trip.
- B30: Home's map has Zoom in and Zoom out buttons, and says "Map unavailable" when it cannot be drawn.
- B32 (part 3a, invite links): an invite is linked to the pin it comes from; the inviting driver reads that pin without its exact point and label, removing a pin cancels its pending invites, and an invite's expiry tells the driver.
- B30: Home's map opens on the member's area and the nearest campus when a recent pin or an earlier location grant gives one, and shows the position dot where the permission was already given.
- B52: DG chapter 01 (target architecture and sizing: the compose profiles, the one database, the Realtime limits per environment, the design's load model and scale-out path), chapter 06c (rollback: what the script puts back by itself, fixing forward, the console alone, and a restore of the pre-deploy dump with its manual recipe), chapter 12 (the go-live checklist: the host, identity, security validation, personal data, the legal questions left to USJ, the wallet, the fuel-price source and operations), chapter 13 (incident response: the five steps of RB-IR against the tools that exist today), chapter 15 (what runs by itself, the maintenance calendar with its state, dates for STI's calendar, the day-to-day scripts) and the annex (what the generated configuration reference covers and does not, the runbook index). Drafts: lines that need a real run are marked UNVERIFIED, and what the design asks for and the repository lacks is marked NOT BUILT. They wait for B108's rehearsal. Chapter 11 and the French « Synthèse » are still stubs.
- B52: DG chapter 11 (upgrades, patching and key rotation: the monthly OS and image routine, the vendored Supabase compose bump with `supabase-docker-diff.sh` and upstream's `upgrades.json`, what a PostgreSQL major upgrade needs, the app's yearly upgrade and the `app.min_version` gap, certificates, and the rotation of each secret with its state) and the DG's French « Synthèse ». Drafts: lines that need a real run are marked UNVERIFIED, and what the design asks for and the repository lacks (the five runbooks, the Trivy scan, a rotation procedure for the Supabase key set and the database passwords, the re-hash of bans, the `rpc-compat` check, the console route for `app.min_version`) is marked NOT BUILT. Chapters 03 and 15 now point at chapter 11. They wait for B108's rehearsal.
- B32 (part 3a, sending an invite): a driver of a scheduled trip invites the owner of a matching open pin on an invite quote; the invite holds no exact point until it is accepted, the 7-day decline cool-down and the daily and per-passenger caps apply, and the passenger is told.
- B52: DG chapter 14, the STI integration sheet as the design sets it, checked against `main`: what sits in front of CoUSJ, the sheet (hostnames, methods, paths, content types, headers, size limits, WebSocket, the block page, expected exclusions, exemptions, traffic profile), the client-IP chain, the health URL, WAF logs, the evidence and what to re-check after a policy change. The WAF lane (B50a) is not built, so every measured value is still a design value and the chapter says so. Lines that need a run are marked UNVERIFIED; what the design asks for and the repository lacks is marked NOT BUILT (STI's two TLS choices at Caddy, `infra/waf/`, the `waf` profile and `waf-*` names, the `media-upload` and `wallet-webhook` functions, the OpenAPI generator, `errors.*`, which the project dropped). Chapter 04 now points at chapter 14. The chapter waits for B108's rehearsal.
- B41: the console's Users page searches members by name or e-mail address; each hit shows the account state, the staff roles and the month the member joined.
- B38a: the driver's app now reads its own live session each time it joins its restart topic, so a restart or an end it missed is not carried on until the time limit: the sharing restarts after a roster change, and stops, with a sentence for the driver, after any other end.
- B106: dossier Annex I (WAF integration summary), the one page STI configures its WAF from: names, methods, paths, content types and limits, the WebSocket rules, expected exclusions and exemptions, the client-address chain, the health URL, WAF logs, TLS, and what is left before any WAF claim can be made. The WAF lane (B50a) is not built, so every value is a design value and the annex says so; NOT BUILT and UNVERIFIED lines mark the rest.
- B33: members who share a trip now see each other's name and person card: the driver and a passenger, and two passengers of one trip, as long as their seats are not cancelled or were cancelled less than a day ago. A block, a suspension or a ban still hides them.
- B41: the console's member page shows one member's identity, Verified date, attestations, report counts, reliability counts, block count and staff roles, with a link to the Sanctions page for that member.
- B38a: the Start trip tap now shares the driver's position. After `start_trip` worked, the app checks the phone's location setup, starts a live session and the sharing task, and listens for a restart. The driver is told, in a sentence, when sharing did not start or stopped by itself, and the trip runs either way. Sharing ends when the driver's trip page reads a finished trip.
- B52: installation guide chapters 01 (prerequisites: the pinned versions, what `pnpm dev:doctor` checks and does not check, Docker Engine first, Ubuntu and macOS notes with the doctor's real output on Linux), 02 (get the code: clone, install, tools, hooks), 03 (configure: the local backend needs no `.env`; the app's and the console's two public values; what stays secret) and 04 (start the backend: what `pnpm dev:up` does, the addresses, what is not running locally). Unverified or unbuilt points are marked UNVERIFIED or NOT BUILT, and none of it was walked on a clean machine yet (B107).
- B38a: the driver's sharing task now hears the server's "session ended" message on the session's topic, ready for the app to stop sharing on it (next part).
- B32 (part 3b): a member can accept a driver's invite on a fresh route quote; accepting books the seat, gives the driver the pickup point, and closes the member's other invites and requests for that day.
- B41: the member page has a Decide panel (warn, suspend for 7 or 30 days, lift the suspension that stands) in a right-hand column, using the page's own read of the member instead of a second one.
- B52: installation guide chapters 05 (load the demo data: the two seed layers, the 40 fictitious members and how they sign in, `pnpm demo:reset --target local` step by step, why the data is dated from the reset, what the seed does not load yet) and 08 (run the tests: every layer with its command and what it needs, the fast layers, the database, integration and sign-in tests, the console and Maestro end-to-end runs, `pnpm verify`). Unverified or unbuilt points are marked UNVERIFIED or NOT BUILT, and none of it was walked on a clean machine yet (B107).
- B38a: the driver's app now stops sharing when the server ends the live session for any reason it writes (a block, a sanction, the kill switch, the time-limit job), and tells the driver, instead of going on until the time limit.
- B32 (part 3b): a member can decline a driver's invite and a driver can withdraw one; after a decline the two cannot send each other a new request or invite for a week.
- B52: installation guide chapters 07 (run the console: what the pages are today, the three build values, the dev server, the Caddy-served build and `pnpm e2e:console`, and that signing in to the console is not built yet), 09 (troubleshooting: memory and the WSL cap, ports, the single issuer host and the router DNS-rebinding case, Keycloak start-up, where `pnpm dev:up` stops, line endings) and 10 (clean up: stop, reset, delete the data volumes, images, the files and tool folders the guide made, removing everything). Unverified or unbuilt points are marked UNVERIFIED or NOT BUILT, and none of it was walked on a clean machine yet (B107).
- B41: the member page and the Sanctions page offer "Ban this member" (an admin's step, with the typed word BAN, a reason of 10 to 500 characters and an optional message to the member) and "Lift this ban". The page does not decide who may ban or when a sign-in is fresh enough: the server's sentences (`forbidden`, `reauth_required`) show in the dialog, which keeps its text and its request id.
- B41: the console sidebar lists Members, which opens the member search.
- B52: installation guide chapter 06 (run the app: the Android toolchain and an emulator, the app's three public build values, `pnpm android:device`, the dev server and the three `adb reverse` ports, signing in as a seeded persona, what the local stack lacks, and why a physical phone on the local stack is NOT BUILT). The guide's French « Synthèse » and its French cover subtitle (« Guide d'installation »). None of it was run: unverified or unbuilt points are marked UNVERIFIED or NOT BUILT, and the guide is not yet walked on a clean machine (B107).
- B41 (part 3): the member detail the console reads now carries the 20 newest reports against the member and the 20 newest they filed (id, category, status, date), and the 50 newest moderation rows against them (action, dates, lifted, who decided, reason; the last two hidden on a member's own page), so the page can show its Sanctions and Reports blocks.
- B32 (part 3b): when a driver takes back an invite, its passenger's inbox says "Invite withdrawn" instead of "Request withdrawn".
- B41 (part 4): the member page in the console now has a Sanctions block (the member's moderation rows, newest first: step, date, end, lifted, and the reason and moderator when the server sends them) and, under the Reports counts, the newest reports each way as links to the report page.
- B32 (part 4, Edge Function half): the quote computation for an invite and its narrowed answer (detour in whole buckets, pickup range, arrival in whole minutes), with its schema.
- B45: the console's settings RPCs, `admin_list_settings` and `admin_update_settings` (versioned, audited, whole-or-nothing), and a 60-minute cap on the step-up window.
- B32 (part 4, database): the route quote for an invite can be started. The trip's driver, and the invite's passenger, can ask for one; the Edge Function and the app follow.
- B38: the trip page reads the trip again as soon as a seat is booked, boarded, cancelled or dropped off, from the trip channel's roster message.
- B45: `@cousj/schemas` and `@cousj/api-client` read the settings registry and save a versioned change (`admin_list_settings`, `admin_update_settings`), with a client-side check of a value against its key's schema.
- B32 (part 4, database): the route quote for an invite can be stored (`svc.store_route_quote` takes mode `invite`).
- B32 (M28 part P2): the driver's route map can draw the passenger requests it is choosing among, each as the area the passenger chose (a disc of 500 or 1000 m and a taupe badge, larger with a navy ring when selected), and tells the screen which one was tapped.
- B45: the console's settings form: every registry key by group with its unit and bounds, a diff of old and new values inside the reason dialog, and one save with the version each key was read at.
- B25: `subscribeNotifications` in `@cousj/api-client` and `parseNotificationCreated` in `@cousj/schemas`: the app can
  hear notification.created on the member's own `user:` topic. The inbox and bell wiring follows (part 3).
- B32 (M28 part 1): the app can read the passenger requests along a driver's trip, each with its "invited" mark, so the "Invited" row can stay after a reload. The Find passengers screen itself comes in the next parts.
- B25: the signed-in shell joins the member's `user:` topic; the bell reads its count again and an open inbox puts new
  rows in front of the ones it holds, on each notification.created and on each join of the topic.
- B45: `admin_settings_history`, the shape rules of the ETA time-of-day table, the trip time window, the quiet hours and the pin distance (all four editable again), and the production-only refusals of the sign-in provider, the demo profile and an empty support contact.
- B32 (M28 part 2): the app can load the passenger requests along a driver's trip with the "invited" mark, read once and again only when asked. The Find passengers screen itself comes in the next parts.
- B32 (M28 part P3a): the pieces of the driver's "Find passengers" list: one row per passenger (full name, ✓ when verified, area and time, about how many minutes the stop adds, "Invited"), and the driver's route map can now draw those areas. The screen itself comes in the next part.
- B41 (part 5): a member's page in the console now shows how many confirmed late arrivals the member has in the last 12 months, beside no-shows and late cancellations.
- B32 (M28 part P3): the driver can open "Find passengers" for a trip and see, over the map, the areas where members are looking for a ride along the route, with a sheet that lists them: how many match, each person's full name, the area and the time they need, and about how many minutes the stop adds. Tapping a row or a badge selects it. Inviting comes in the next part.
- B32 (part 4): a driver can ask for the quote of an invite and the invited passenger can re-quote before accepting; the app's API client has `quoteInvite` and `quoteInviteForRequest`.
- Edge: `EDGE_TLS_MODE` picks how TLS ends at Caddy. `acme` (empty means this) is today's behaviour. `files` serves STI's certificate and key from `$COUSJ_DATA_DIR/certs` (mounted read-only at `/certs`) with a `tls` line on each site and no ACME. `http` serves `http://` sites on port 80 only, with automatic HTTPS off, for a WAF on an isolated network. `EDGE_BIND_ADDRESS` names the one host address that serves ports 80 and 443 (needed by `http`). `preflight.sh` checks each mode (the certificate covers every name, has not expired and matches an owner-only key; `http` needs `TRUSTED_PROXY_CIDRS` and a bind address), `smoke.sh` calls the bind address on port 80 in `http` mode, and `compose-guard` reads a bind-address variable as the port's host. No certificate or key is in the repository.
- B32: a passenger can see a driver's invite with its pickup time and accept or decline it, and an invite that went stale says so.
- B45: `@cousj/schemas` and `@cousj/api-client` read `admin_settings_history` (the saved versions of one key); the console has a `SettingsHistoryDrawer` that lists them, newest first, with the old and new value, the reason and the Beirut time, and never who saved.
- B32 (M28 part P4a): the app can send a driver's invite to a matching passenger on a fresh quote, asking "Invite anyway?" only when the stop would break the driver's promise.
- B32 (M28 part P4b): on Find passengers the driver can invite the chosen passenger with one tap on "Invite {name}". A stop that would break the driver's promise asks "Invite anyway?" first; a sent invite shows "Invite sent to {name}" and chooses the next passenger. The sheet also says the trip's day and campus.
- B32 (M28 part P5): a driver can open Find passengers from "Find passengers now" on the Published page and from a "Find passengers" row on a scheduled trip that still has a seat left. Two Maestro flows (find-02, find-03) are written for the driver's side; they have not been run.

### Changed

- B02a: `pr-checks` runs on the merge queue's merge groups; `ci-ok` there needs every job green in that run, and
  the migration checks and gitleaks compare the group with its own parent commit.
- B14b (part 3, the map; security-critical): MapLibre React Native 11.4.0 pinned exactly (ADR 0015);
  `CousjMap`, map style D with its tiles, glyphs and sprite filled from the config, hidden from screen
  readers, with our own credit; location asked once, the first time the pin picker's map opens, after an
  in-app explainer and Continue (Q8b; 05 §10.1; 08 BR-07.1), never on Home or at app start, and the map
  still works when it is refused; `native-guard` and `cleartext-guard` allow fine and coarse location only, and
  `native-guard` refuses an iOS "always" key or a `location` background mode (08 §16.2, L-2).
- B14b (part 4, the map settings; security-critical): `CousjMap` reads `map.tiles_source`, `map.tiles_url`,
  `map.glyphs_url` and `map.sprite_url` once per launch through `getMapConfig` (`@cousj/api-client`), parsed by
  `parseMapConfig` (`@cousj/schemas`) apart from the boot's config; `openfreemap` switches to OpenFreeMap's
  public set with no app update (07 §6.5, 04 §4.1); an unset or unreadable config draws no map and never falls
  back to a third-party host on its own (01 AR-6).
- B02a: CI caches (the pnpm store, Gradle, Jest) are restored on every run but saved only by runs on `main`
  (the nightly, a manual dispatch or a push), so pull request runs no longer fill the 10 GB Actions cache.
- B14b (part 5, the route map): `RouteMap` draws a trip on `CousjMap`: the route navy on its white casing, the
  trip's campus pin and the departure, numbered stops and my pickup as symbol layers in 07 §6.4's order, framed
  on open inside the padding its screen gives. The marker images and the chips come with the next parts.
- B14b (part 6, the marker images): the driver's start, my pickup and the campus pin, and the invisible campus
  block, as PNGs at @1x, @2x and @3x drawn from SVG by `tools/markers` (`--check` re-renders and compares), and
  registered by `RouteMap` through MapLibre's `Images`.
- Process: CLAUDE.md slimmed for the cloud project (its hard, database, security, app and console rules kept word
  for word but for the matrix cells, automatic staging deploys and the merge rule); design 09 and `CONTRIBUTING.md`
  become background on process; the repository is public (APP-CONCEPT §2, design 09).
- ESLint 10; the shared ESLint module is `packages/config/eslint.js`, so ESLint 10 never takes it as a
  folder's (empty) config; `@types/node` stays on the Node 24 line.
- S0-163: the lean step loop. A step's evidence is in its step record
  (`evidence/steps/<step id, lower case>/record.md`); its pull request is opened last, not as a draft,
  with a short body; pass 2 is one review round by default, two for a security-critical step or after a
  fix in code; Dependabot opens no pull request for a routine update (its security updates, which exist
  in practice for the npm lockfiles only, still open theirs), and routine updates are taken in one grouped
  pass before each gate; a planted-failure proof is a test or a local run, never its own pull request.
- B01b (audit of Thu 12 Nov 2026): the `security-critical` label also covers the files that can relax
  a scanner, a hook or a coverage floor (`osv-scanner.toml`, `pnpm-workspace.yaml`,
  `security/splinter-allow.yaml`, `.githooks/**`, `.claude/settings.json`, every Jest config); every
  deferred item of the audit has a step card that owns it.
- B01b (security cross-check of Thu 12 Nov 2026, of #61, #76 and #77): the console's R-2, R-5 and R-6
  lint rules cover every source file of `apps/console` in every script extension (tests lift only the
  R-5 storage bans and `innerHTML`, the build scripts only `no-console`, and no file imports a test),
  and the dist scan refuses any JWT-shaped string in linear time, not only one whose header starts
  with `"alg"`: after other base64url text too, and with whitespace around the header (06 §13.4
  amended; review round 1).
- Security pass osv-december: Expo 57.0.32 and two overrides (glob 14.0.4 for `@expo/fingerprint`,
  minimatch 11.0.5 for every minimatch 10) fix GHSA-mrhx-c7xc-m3w5 (zod 3), GHSA-3g3m-2fjr-6pw4 (glob 13)
  and GHSA-g3hv-75wg-m249 (minimatch 10), so their exceptions are gone; a check keeps them fixed. The
  deepmerge exception (no fixed version) stays until the student renews it.
- Security pass deepmerge-withdrawn: GitHub withdrew GHSA-gcqx-w48m-w2h4 (deepmerge) on Mon 16 Nov 2026, so
  its exception leaves `osv-scanner.toml` and `audit.ignore` instead of being renewed, and both lists are
  empty. A check refuses an exception for a withdrawn advisory, and `osv-scanner.toml` may hold nothing but
  comments and `[[IgnoredVulns]]` entries, so an inline `IgnoredVulns` or `PackageOverrides` key cannot hide
  an advisory (review round 1).
- B01b (realign after the audit of Fri 13 Nov 2026): the step order is flexible and work runs in
  parallel where the pieces do not interfere (S0-166, Mon 16 Nov 2026); pass 4 sets a merged step to
  `done`, and the seven merged steps left `in-progress` are `done`; the student's yes to Claude's
  delegated technical choices is recorded; the follow-ups with no owner have a step card.
- B01b (flaky tests, issue #100, #101): the doctor's checks and fetch-tool's .tar.gz install take their command runner
  and extractor, so their tests no longer start real tools; the whole-repository i18n check and the ESLint
  cold load have their own limits; the app's Jest runs on half the cores (the student's choice), and the
  pre-push hook runs one workspace package's tests at a time, so a busy PC no longer runs short of memory.
- B01b: the step loop the student approved on Fri 27 Nov 2026. The PC runs `pnpm verify:fast` and `ci-ok` is the
  proof; the files a change touches decide its review; the evidence is the pull request's description, with no
  new step record; Claude merges when green and asks first only for the sensitive list. The feature freeze is
  Thu 31 Dec 2026.
- B02a (CI cost, plan C3): `pr-checks` starts the Supabase stack once a run, not three times: the canary and
  `pnpm idp:test` run at the end of `db`, the `idp` and `canary` jobs are gone, and `ci-ok` needs `static`,
  `unit` and `db`; a label event no longer starts a run (`labeled` left the trigger types: no job reads a label).
- Dependabot stays inside Expo SDK 57's pinned set (#44), and Expo's packages move only with
  `expo install --fix` (#48). Routine version bumps merged before S0-163: the Actions group (#12), prettier
  3.9.10 (#14), busybox 1.38.0 (#25), supabase 2.120.0 (#26) and two npm minor and patch groups (#50, #57).
- B01b: the gitleaks rules test's setup gets its own time limit under load (#67). B00: UD-READY items 2, 4
  and 9 (#51): tokens v1.11 with `color.ext.chatBubbleTheirs`, and the long-text, 200 % text and 320 dp states
  checked on the built screens instead of 560 new frames (S0-161).
- B01b (docs clean-up after the audit of Thu 26 Nov 2026): `docs/steps.md` shows the B14, B16 and B18 splits,
  B06 as blocked and the pull request of every merged step; the step cards carry the flexible order (S0-166)
  and each card's real need; the decisions log records the student's confirmations of Thu 26 Nov 2026; the
  README, the device page and the demo script are brought up to date (the phone is the student's own); this
  file gains the lines of fourteen merged pull requests that had none.
- B08b (every sign-in asks which account): Sign out ends the session in the app only (the student's answer of
  Thu 26 Nov 2026), so the provider's own session may stay in the phone's browser; the authorise URL now
  carries `prompt=select_account` on every attempt (Entra shows its account picker; Keycloak 26.8 ignores
  it, so the test realm always asks, the next line), and `tools/keycloak/select-account.int.test.ts`
  checks on the running Keycloak that a kept session never signs anyone in silently (08 §5.4 step 2 and
  §5.7, dated lines).
- B08b (the test realm always asks, Q85 A): `cousj-supabase`'s browser flow is the username and password
  form alone, with no cookie step, so a Keycloak session kept after an app-only sign-out never signs anyone
  in silently; the realm also brings the client-secret flow; `select-account.int.test.ts` records the
  behaviour with the override (a second persona in the same browser gets Keycloak's different-user refusal).
- B02a, CI minutes: an edit of a pull request's title or description that leaves the base branch as it
  was runs `ci-ok` alone, which checks the live title and passes only when the same head commit already
  passed `static`, `unit` and `db` in an earlier run (`tools/ci/ci-ok.ts`); edits get their own concurrency
  group, so one never cancels a run of the code; the title check moved from `static` to `ci-ok`; the unit
  job caches Jest's transforms for the later code runs of the same pull request.
- B02a: `main` no longer requires branches to be up to date (the student's decision, Wed 9 Dec 2026), so a
  pull request behind `main` merges on its green `ci-ok`; the nightly's new `pr-suite` job calls
  `pr-checks.yml`, so `static`, `unit` and `db` run on `main`. It runs only when `main` moved since the
  last green run (lighter option; its `gate` job, `tools/ci/nightly-gate.ts`): at most about 20 min a
  night, nothing on nights with no merge after a green nightly.
- Note files (B02a, process): a pull request no longer edits `CHANGELOG.md`, `docs/AI-USAGE.md`,
  `docs/decisions-log.md` or `docs/steps-status.yaml`; it writes its own `docs/notes/<name>.md`. `pnpm docs:fold`
  appends the landed notes to the logs in a fold pull request, `docs:check` refuses a row or a status written there by
  hand, a landed note edited and two notes that disagree on a status, and `pnpm docs:adopt <name>` moves a branch's
  hand-written rows into a note.
- `/land` (B02a, process): the merge step uses a short-lived token of the student's GitHub App `cousj-lander`,
  minted only after every guard passes, so an enqueue starts the merge queue's checks; reads and refusal comments
  keep the job's token, now read-only on contents.
- B18b part 3: the console site body moves to `infra/caddy/sites/console.caddy`, imported by staging's
  `Caddyfile.tmpl` and by the local prod-like site `infra/caddy/console-local.Caddyfile` (:8088).
- B02a: `/land` reads `Author: Haiku` as well as Opus and Sonnet. The critic must still be Opus or Sonnet and another model than the author, so a Haiku critique never counts.
- B02a: `/land` reads every model an Author line names as a writer, and needs a clean critique on the head by Opus or Sonnet for each writer, from a model other than that writer. "Author: Sonnet draft, rebuilt by Opus" now needs a clean Sonnet critique and a clean Opus critique. A Haiku author named with another model stays refused. The refusal names the writer whose critique is missing.
- B28: the publish pages ask the server for the route quote (trip-quote, mode `publish`), so M16 shows the usual drive time and Publish carries a real quote id.
- B39: new pgTAP tests pin the report dedupe per reporter, the legal hold on the reported thread only, the evidence
  thread choice, a trip report's target and booking, the request note and the open statuses; B40: a queue page with
  exactly the limit left has no next cursor. Tests only: no migration.
- B41 part 2: `admin_grant_role` and `admin_revoke_role` read their step-up window from the setting
  `wallet.step_up_max_age` (minutes) instead of a fixed 10 minutes.
- B42 (part 3, 06 §9.4): `admin_get_dispute` returns `pending_marks`, `[{event_id, role}]`, the booking's disputed no-show
  marks in event order, so the console can build `admin_resolve_dispute`'s `p_marks`. Nothing else in the read changes.
- B38a: the native-permissions check (`cleartext-guard`, used by `native-guard`) now accepts the Android foreground-service permissions that live car sharing needs; background location is still refused.
- B39, B40, B38a: new pgTAP tests pin the report inputs and the rule each refusal names, the faculty and sender labels
  of the evidence, the repeat of a message report, the report rate window, the report helpers (banned and deleting
  members out of every context), the queue's filter and cursor shapes, the 12-month count, the lifted sanctions, the
  20-row caps, a staff member who drives the reported trip, and the instant a live session expires. Tests only: no
  migration.
- B16b: `host-audit.sh` follows the `bin` link when it checks that nobody else can write there.
- B18c: the console takes its public values (API URL, publishable key, environment, end-session URLs) from a
  `/config.js` file that `deploy.sh` writes on the host from the host file's public names, so one console build
  serves any host and no value that the key generation decides is baked in. The build values still work (the local
  run and the tests use them). `VITE_GLITCHTIP_DSN` is gone: the project runs no error-tracking server.
- B38a: design 08 §6.3 (the `live_sessions` row) and §8.2 now state that a block hides a live-sharing session from the passenger, whichever of the two blocked, while the driver keeps their own, as the policy has done since #467.
- B16b: `deploy.sh` fetches `main` from `christoyaz/cousj`.
- B38a: design 08 §20's `live_sessions` inventory row says accepted passengers read a session unless a block separates them from the driver in either direction, the rule §6.3 and §8.2 already state.
- Design 08 §20 and design 02's table of tables: the readers of `live_sessions` now read "while the session is active" and name the block rule, as 02 §6.10.1, 08 §6.3 and 08 §8.2 already say. Wording only: no table, column, function, policy or data field changes.
- `docs/data-inventory.yaml`: every `live_sessions` column row now says the readers are the trip's driver and the trip's confirmed or boarded passengers while the session is active, unless a block separates them from the driver (02 §6.10.1; student decision of 17 Dec 2026). Design 02's table of tables (row 38) now says "confirmed or boarded", as 02 §6.10.1 and `rls_can_watch_live` already do. Wording only: no table, column, function, policy or data field changes.
- B38a: design 08 §6.3, §6.8, §8.2 and §20 now say "confirmed or boarded passengers" for live sessions and the live topic, as 02 §6.10.1 and the policy do; the `live_sessions` rows of `docs/data-inventory.yaml` list staff as readers of dispute metadata only, through `admin_get_dispute`; the `security/rls-matrix.yaml` comment on `public.live_sessions` names the block clause; design 08 §6.3 and §20.4 name the staff line too, and design 04 §5.5 states the live topic's block rule and confirmed or boarded wording. No policy, test or migration changes.
- B32 (part 3a): the driver's pin search leaves out a pin whose owner already holds a seat for the same need, so a driver cannot learn that a member rides that day.
- B38a: a driver whose live-location consent was withdrawn, or whose consent text has a new version, is now asked again at Start trip. The same sheet as at Publish opens ("Live location while you drive"); Share my location records the text shown and starts sharing, and Not now lets the trip run without sharing, with a sentence. Nothing is shared before the driver agrees.
- B38a: a driver whose app was closed during a started trip, or whose sharing stopped, sees « You're not sharing your position » on the trip day with « Tap to share it with your passengers ». Only that tap shares again, and it asks for the live-location consent first when it is due. The reason sharing last stopped by itself (time limit, ended session) now stays on the trip day after the driver left it and came back.
- B40 (06 §9.3, console): the member page and the Sanctions page show the Ban button and the lift of a ban to an admin
  only; a moderator still warns, suspends and lifts a suspension, and sees "Only an admin can lift a ban." on a banned
  member. The server still refuses every call a moderator makes; the page only stops offering it.
- B32 (part 3a): the driver's list of matching passenger requests keeps a request the driver has already invited and marks it invited, so the "Invited" row stays after the sheet is reopened.
- B38a: `subscribeLiveRestart` now shares one `user:` channel with the other listeners of the topic instead of joining
  it alone, so a second listener (the inbox's, B25) is not left deaf and the first to leave does not remove the channel.

### Fixed

- B02a: native-guard's Gradle reads Maven Central through Google's mirror and retries a refused download longer,
  after repo.maven.apache.org answered HTTP 429 to CI; a new `main-caches` workflow saves main's Gradle cache
  after each change lands (the nightly alone left it at 10 Dec).
- B08b (Sign out, #209): when supabase-js cannot end the session and `signOut` removes the stored session
  itself, auth-js emits no `SIGNED_OUT`, so `signOut` now runs the boot gate again (`rerunBoot`, the
  caller's `useBoot().retry`) and the app lands on Welcome with no restart.
- B08b (M01, #208): the root layout draws M01's splash while the first boot runs ("Starting…" after 3 s) and
  the unreachable state ("We can't reach CoUSJ right now.", Try again, Get help) over any guarded route, so a
  member never sits on the tabs while the server does not answer; the routes under it are hidden from screen
  readers, and help and the legal pages stay reachable.
- B15 (the route quotes, #200): `svc.store_route_quote` reads the route line only when it has the members
  `type` and `coordinates` alone and every position is two JSON numbers. PostGIS took null and "abc" as 0, true
  as 1 and "35.6" as 35.6, and honoured a `crs` member; `publish_trip` copies the line into the trip, so a NaN
  that `trip-quote` writes as null would have put a point at longitude 0 on a published route.
- B23 (the demo seed's integration test): the seed is loaded at the moment the test runs, not at a fixed
  Wed 2 Dec 2026, 08:00 UTC. The helpers read its rows against the database's clock, so Tarek's 7-day
  suspension ran out at 08:00 UTC on Wed 9 Dec, and every `db` job failed from then on.
- B12 (issue #100): the CI Realtime join flake of the `db` job. The topic harness waits, before its first test,
  until Realtime's broadcast replication slot is active and one broadcast has made the round trip
  (`tools/realtime/ready.ts`, at most 30 s, then it fails as "Realtime replication not ready"): on a cold tenant
  Realtime answered the first private join before the slot existed, and that test's one broadcast was lost. A
  planted cold start proves the wait on every run, its own wait bounded at 90 s, one failed replication start of
  Realtime's back-off. A join on a topic the client still holds fails at once, and
  every channel is removed after each test, so one failure no longer fails six tests. `tenant.ts` says how many
  probes it took and how the first ended, the readiness line which start the run met (cold, replication down,
  warm), and every probe command of the harness fails at 5 s instead of hanging; a failed or cancelled `db` job
  prints the Realtime container's log. 05 §8, D7 and
  02 §6.6.1 amended: the app also refetches the inbox on the first `SUBSCRIBED` of its `user:` channel (B25
  builds it).
- B02a (local CI parity): `pnpm verify` also runs the PR-title rule (`node tools/ci/pr-title.ts --local`,
  with the title in `PR_TITLE`, counting " (#999)" until the PR number is known, and the commit-msg rules
  on every commit of the branch as a warning only, since CI has no commit check), Semgrep (the pinned
  image, through Docker) and osv-scanner (now pinned for Windows too), with CI's versions and arguments;
  osv-scanner and Semgrep refuse any other version, and say which cause stopped them; osv-scanner also
  refuses fetch-tool's binary unless its SHA-256 is the pin (review round 2).
- B01b (retro reviews of #35, #37, #47, #80, #81, #90 and #92): the lint rails of 09 §2.6 now refuse every
  `@supabase/` package and template imports of the server-only code, and console output reached through a
  global object, an alias, a cast or a default value; the doctor takes its allow-lists from `auth-gucs.ts`;
  `AppTextField` treats a blank error as none; a disabled checked `ToggleChip` reads as disabled; the
  inventory check refuses a one-element enum list. The leftovers have owners in BUILD-STEPS.
- B05b (part 5a, the shared state helpers): `src/ui/state.ts` is the one place for the ripple's opacity, the
  props that hide a node from the screen reader (with `hiddenIf` for a node hidden behind a flag) and
  `NO_CAP`, and a test refuses a copy in any other file of `src/ui`; `AppButton`'s focus ring is now hidden
  from the screen reader on iOS too; `AppText` takes no `allowFontScaling`, so no caller can turn OS font
  scaling off; `withAlpha` has its tests.
- B08b (issue #120): `parseAuthCallback` answers invalid when a query or fragment pair's decoded name is
  empty or holds a character outside `[A-Za-z0-9_.-]`, so `&=access_token=T` or `&=code=Y` beside a code
  is never read as a code; a token still answers error first. One leading '?' of the fragment is dropped,
  as the deep-link parser does; the query keeps WHATWG's reading, so `??code=X` has no code.
- B31: an `ActionBar` with two actions (M29's Decline beside Accept) stacks them, full width each, from
  160 % text or once a label would take a second line side by side, so no label breaks inside a word
  ("Decl / ine", "Accep / t" at 320 dp and 200 %).
- B25 (issue #120): `parseLink` refuses a link whose query or fragment pair has a decoded name that is
  empty or holds a character outside `[A-Za-z0-9_.-]` (a '?' or '=' among them), so `&=access_token=T` is
  never passed over as a plain pair.
- B05b (found on the device in B31): a field label too long for one line is no longer cut. Paper's
  floating label is always one line, so at 200 % text "Note to the driver (optional)" showed as "Note to
  the driver (option…"; `AppTextField` measures its label unseen, a little stricter than Paper's room, and,
  when it takes more than one line, draws it above the field in the `caption` role, where it wraps (05 §14).
  The look of that label above waits for the student's answer.
- B05b (found on the device at Android 200 % text): the red `CountBadge` no longer covers the tab's
  icon: on Android its number grows to 1.5 times at most, so "9+" stays a small pill (iOS keeps no cap);
  the `Avatar` initials keep their 100 % size on the circle's own line height, so they are never cut to
  "K…". Both caps are a design change, kept by the student's answer of Wed 9 Dec 2026 (decisions log, Tue 1 Dec
  2026).
- B28 (found by the pre-push checks of the publish screens): the console's error sentence reads a code whose
  sentence names a value (`{{minutes}}`) as `errors.unknown` with the reference, since the console is given
  the code and no details: it never shows a raw placeholder. The test sorts every `errors.*` key: its own
  sentence, a case key or a sentence that needs a value.
- CI (B02a): a title or description edit made while the code run on the same head was still going no longer leaves
  a red `ci-ok` that holds the pull request out of the merge queue. The edit's run now waits for that code run (up
  to 40 minutes) and decides on its result; it still passes only when every job succeeded on that head (#300).
- B31 (issue #203): a member whose suspension is running is out of every ride context as a subject too, so the
  other party of a pending request or a conversation no longer reads their name through `profiles` or the person
  card.
- CI (B02a): `tools/ci/fetch-tool.ts` retries a download that answered a 5xx or a 429, or whose connection failed,
  3 times with a growing wait (5, 15 and 45 s); a 404 still fails at once, and the SHA-256 check is unchanged.
  `tools/ci/semgrep.ts` pulls the pinned image itself, by its digest, through mirror.gcr.io first and Docker Hub
  after, retried 3 times (10, 30 and 60 s), and both docker runs then use `--pull=never`: auth.docker.io's 429s had
  failed every static job (Wed 16 Dec 2026).
- B31 (issue #202): a pending request past its expiry that the minute tick has not closed yet is gone for the
  writes too, as it already was for the reads. `create_ride_request` expires it inline instead of answering
  `duplicate_request`, the pending cap no longer counts it, `search_trips` no longer hides its trip, and
  `withdraw_ride_request` returns `status: 'expired'` instead of writing `withdrawn` and telling the driver.
- B35: `37-chat-reads.test.sql` no longer ends with a `rollback to savepoint`, so pgTAP's `finish()` stops reporting
  "planned 55 tests but ran 51" on a run that passes. The plan stays 55; no assertion changed.
- B39 (tests): the "no coordinate in the evidence" check of the report test matched a timestamp whose second field
  was 33 or 34 with a fraction (about 1 run in 10 to 20). Timestamps are now stripped before the unchanged coordinate
  pattern runs, and two new assertions prove a timestamp passes and a coordinate beside one is still caught.
- B25 (M43): a row that leads nowhere valid shows M68 over the rows instead of in their place, so Back returns to
  the list where it was, with its scroll place.
- B18b part 3: the console's `index.html` is never cached on `/` or a deep link (the header now matches the
  `text/html` response, not the path); zod's JIT is off before any schema is built, so the console's CSP sees no
  eval probe; the start-up gate names the page.
- B19, B42: a staff member who is a party to a contest (contester, other side, the trip's driver or a passenger of
  the trip) no longer sees it in the contests queue, and gets `not_found` (and no audit row) from its detail, as for
  reports (06 R-11).
- B36: `update_trip` answers a number the database cannot hold (a latitude of 1e400) with `invalid_input`, not a raw 22003.
- B19, B41: `admin_grant_role` takes the same lock on the admin rows as `admin_revoke_role` and checks the caller's
  admin role again under it, so a concurrent revoke of the granting admin cannot let one grant through.
- B31: `create_ride_request` answers a blocked caller from an unlocked read, so a blocked member never holds the
  driver's trip lock.
- B02a: `/land` counts a critique of an older head through `carry-over: merge of main diff since <reviewed SHA>` (alone or joined with `comment-only` or `rename`) once the lander has checked the diff with GitHub's compare API: every merge commit in the range merges main (two parents, the second on main, the merged main commits on one line), every file main brought is in the range, and every file of the range is a file the branch never touched. A file both sides changed, a change of main's that the merge dropped (`git merge -s ours`), a hand fix, and a branch file that is main's again are refused and need their own critique. Migrations main brought are left out of the migration-order check of a joined `rename`. Main is read as the tip of the branch `main` (never the bare name, which a tag of that name would shadow).
- B02a: `/land` took a Critique line as a record of the landed head when the head's SHA stood anywhere in it, so a critique of an older head passed with the landed head named in a carry-over sentence (#367). The first SHA of a Critique line is now the head it reviewed, and a Critique line on the landed head that tells of a carry-over no longer counts. A critique of an older head needs its own owner comment line `carry-over: <merge of main | rename | comment-only> diff since <reviewed SHA>`; the check of that diff with GitHub's compare API is part 2, so until it lands no carry-over counts and a changed head needs a new critique.
- B02a: `/land` counts a critique of an older head again, but only through its own owner comment line `carry-over: <comment-only | rename, joined by " + "> diff since <reviewed SHA>` and only after it has checked that diff with GitHub's compare API: `rename` (a migration renamed to another version, file unchanged, the order the migrations run in unchanged) and `comment-only` (a changed Markdown file of the "small" review tier: the root README and CHANGELOG, `evidence/` and `docs/`, but not a rule file, the demo script or the runbooks). A range with a merge commit, a range of 300 files or more, a reviewed head that is not an ancestor, or a commit GitHub cannot compare refuses the carry-over, not the run. A carry-over of `merge of main` is still refused until part 2b lands its check. A not-clean Critique line that names the head, or a carried head, by a short or upper-case id now refuses it too.
- B19: every console RPC now needs a sign-in (SSO) of the same session within 8 hours; an older one answers
  `reauth_required` (401), after the role and MFA checks. It had been left out of `private.require_staff`.
- B39: "Didn't respect the charter" on the report sheet is filed as `charter` (it was `other`), and My reports names it.
- B42 (03 §3.12): a contest now keeps its conversation past the purge date. Opening one (a member's or the system's)
  sets the hold; withdrawing it or deciding it (`admin_resolve_dispute`) ends it, unless a report names the same
  conversation, whose hold stays as 02 §6.5.1 says.
- B30: the "Where to?" page keeps the direction chosen earlier in the session instead of resetting to the hour, accepts `direction` in its link, and starts with the member's last used point as the pickup (or drop-off).
- B39: a member or trip report filed with the yes to the conversation no longer copies a purged chat thread into its evidence or holds it; the report is filed without the thread.
- B42 (part 4c): after the server refuses a decision because the contest changed (`invalid_state` or `invalid_input`)
  the contest is read again, so a retry no longer repeats the refusal from stale marks; a failed re-read keeps the
  open dialog and its text; the reference shown with an unknown error is the start of the request id the console
  sent, as design 06's error message names it.
- B38: a booked passenger (Maya after Karim accepts) now sees the trip page with "You're booked" (or "You're on board", "Completed"), the pickup range from her seat's planned time and the driver row. Before, the app read only the driver's and the requester's pages, so she saw "This trip is no longer available."
- B38a (03 §3.16, 08 L-3; live re-review L3): starting a live session now locks the privacy kill switch's row first,
  so a switch-off that lands at the same moment waits for the start and then ends the new session. Before, such a
  session could stay open with the switch off until its time cap.
- B02a: `db:ready` no longer counts its own pull request when commits were made since the push and the branch has another name (a PR head that is in the branch's history is its own), and `gh` has a time limit (30 s a call, 120 s in all), after which it goes on with main's versions only.
- B38a: `LiveChannel.send` takes a `LivePos` and parses it with `@cousj/schemas` (`parseLivePos`, strict: no extra key,
  no free text, 4-decimal coordinates, 10 m accuracy steps, 15° heading steps, no coordinate while `starting`); the
  parsed copy is what goes out, and a payload that fails the parse is not sent (`live_payload_invalid`).
- B38a: the live throttle needs the wall clock (`wallMs`), drops a fix whose time is before the last send, and drops a
  fix whose timestamp or `wallMs` is not a finite number.
- B39: a chat thread whose purge date has passed, held by a report or not, no longer shows to its two members through
  the tables, the conversation channel or the person card. Only the chat lists and reads had checked the date.
- B39: a chat message can no longer be reported once its thread is past its purge date, held by a report or not; the
  answer is the same as for a message that does not exist.
- B40: a moderator can no longer take or dismiss a report whose target holds a staff role; an admin still can, and the
  moderator can still escalate it or release one they hold.
- B41: `admin_get_user`'s report counts (received, filed) leave out the reports the staff member is a party to, as the
  report reads do (06 R-11), so a reported staff member no longer sees who may have reported them.
- B42: a contest the staff decide to `completed` also earns the trip's driver the Verified milestone when the trip is
  completed and the seat was boarded by code (DL-19), as it already did for the passenger.
- B13c: each `eas.json` profile now names its EAS environment (`development`, `preview` for e2e and staging,
  `production`), so a staging build reads its variables and the Firebase file. A test keeps it so.
- B16a: `preflight.sh` and `deploy.sh` refuse an environment file line that Compose could read differently from the checks (a trailing comment or space, a quote closed on a later line, `${B:-x}`, a repeated name, `export`).
- B32 (part 3a, part A): a driver's pending-request count, a report's request note and a passenger's pending-request cap now look at requests only, so the invites that come with part B never count as requests to answer, never show as a member's own note, and never fill a passenger's cap.
- Every `python3` call of `deploy.sh` and `smoke.sh` runs as `python3 -I`, so nothing in the working directory is imported as root.
- B16a: the host-scripts test "agrees with docker compose" no longer times out at Vitest's 5 s default on a loaded CI runner (limit 30 s; its assertions are unchanged).
- B16a: `host-audit.sh` compares the set of `AllowUsers` names, since `sshd -T` prints one line per name (the check failed on every real host).
- B16b: `lib/host-install.sh` allows `lib/backup.sh` (copied to the host, `backup.sh` sources it) and `lib/gen-values.sh` (checkout-only: syntax-checked, never copied). Before this, the first staging deploy would have refused the release.
- B17: `lib/backup.sh` took the folder two levels above the script as the release. The timers run `/opt/cousj/bin/backup.sh`, a link into `bin-releases/<sha>` that holds the host scripts alone, so that folder was `/opt` and the nightly backup would have failed on the first night (no `images.lock`, no Compose files). When the script's own tree has no `images.lock`, the release is the one `/opt/cousj/current` names.
- B40: `58-sanction-involved.test.sql` moved the fixture trip's departure to tomorrow at the current time without moving its window end, so after about 06:25 UTC (the fixture's fixed 08:25 Beirut window end) the update broke `trips_window_chk` and the `db` job went red on `main`. The window end now moves with the departure.
- B40: when a suspension ends by itself, the member's repeating trips start again at once (an early lift already did), instead of on the next day.
- B17: `restore.sh <snapshot> --storage [--live]` asks restic for the size of the snapshot and refuses, with nothing changed, when the disk of `data/` lacks that size (a tenth more, a block per file, 1 GiB) or enough inodes. A big or planted snapshot could otherwise fill the disk that holds the live database.
- B40 (part 4): two admins suspending each other at the same moment can no longer leave the app with no active admin: the second suspension is refused.
- B33: after a rider you cannot see leaves the car (a cancelled seat or a no-show), the trip page no longer gives you the old route line, and the stops table no longer gives you the stop legs, until the route is recomputed, and never on a trip that is over.
- B38a (security re-review M1): every end of a live session that the stop rules, the kill switch and the cap job write (a block or seat change,
  the 2 h cap, the trip's own ends) now broadcasts `live.ended` on `live:<id>`, generic, and a roster change also sends the driver
  `live.restart` on their own `user:` topic. Before, an open channel kept delivering after the end until the next token
  refresh. The apps' reaction is a later PR.
- B33: a seat that was cancelled (by you, the driver or the system) less than 24 hours ago still shows you the trip's card, so the cancelled booking no longer points at a trip you cannot read. After 24 hours, or across a block, it does not.
- B36: the driver's cancel sheet says "{{n}} passengers will be told." and adds "and fully refunded" only when the wallet is on (X6).
- B30: Home draws its map, credit line and zoom buttons only after the card is measured, so the credit line is never one frame low.
- B17: `docs/runbooks/backups.md` no longer tells the operator to delete a stored access policy that a portal-made SAS does not have; it says to sign the new SAS with the other key and rotate the old one.
- Design 01 §7.4 listed `ops-health` under `POST`; it answers `GET` and `HEAD` only (`supabase/functions/ops-health/health.ts`). DG chapter 14 now says `eta-live` has no HTTP entry point yet, instead of listing it as a deployed function.
- Design 01 §7.4: the WAF sheet no longer lists an `errors.*` host, its Sentry-envelope content type, its CORS preflight or its block-response variant; no error-tracking server is run (ADR 0017).
- B41: the Sanctions page no longer sends its member read, step preview or member search again when the window regains focus after a refusal.
- B40: a report that was escalated is assigned only to an admin; assigning a report to the member who already holds it no longer writes an audit row; and an admin who reopens an escalated report now alerts the other admins again.
- Design 01: the architecture diagram, the data-flow table (row 5), the error-tracking row's dev, CI and staging cells, the `GLITCHTIP_*` variables row, the `errors` hostname row and the console CSP `connect-src` no longer name an `errors.*` host; no error-tracking server is run (ADR 0017).
- Edge: the `trusted_proxies static` line of the Caddyfile is now imported from `infra/caddy/sites/trusted-proxies-on.caddy` only when compose sets `CADDY_TRUSTED_PROXIES=-on`, which it does only for a non-empty `TRUSTED_PROXY_CIDRS`. With an empty list, the empty `trusted-proxies.caddy` is imported and the Caddyfile has no such line, so no proxy is trusted and `{client_ip}` is the TCP peer. `CADDY_TRUSTED_PROXIES` is a derived name: empty in `.env.example` and `staging.plain.env`, and ignored if typed (compose sets it). Before, an empty list reached Caddy as `trusted_proxies static` with no argument.
- Design 01: §14.3 is now "Error tracking: none"; the production cell of the error-tracking row, the log retention row, the health-check row, the Realtime alert row, the alert-channel line, ARCH-9, OQ-4, OQ-6 and the source list no longer name GlitchTip. Design 06: the console's CSP, its `connect-src` note, AC-5, the stack table's error-tracking row and the no-analytics line no longer name GlitchTip, `@sentry/react` or `ERRORS_ORIGIN` (no error-tracking server is run, ADR 0017).
- Design 01: the GlitchTip, Sentry SDK, `@sentry/cli` and `observability` profile rows (§3 tables, §5.4.2's folder tree, §5.4.4's profile table and sets, the secrets and backup tables, the licence cost row, the scale-out and sizing tables) now say they are not run, as ADR 0017 decides; the "full profile" figure is stated as about 4.6 GB without GlitchTip.
- B38a: `parseLiveEnded` and `parseLiveRestart` accept the `id` (a uuid) that Realtime adds to a delivered payload and keep nothing of it; any other extra field is still refused. Before this, the app's live.ended and live.restart handlers were never called outside the unit tests. A new integration test hands the real events of a block and of the kill switch to the app's own `openLiveChannel` and `subscribeLiveRestart`, and a mobile test runs the Start trip chain (task, restart watcher, live.ended listener) to show the listener stays on for the whole sharing time and is off after a stop.
- DG chapter 11, backup credentials row: dropped the sentence that said `backups.md` still tells the operator to delete the old SAS's access policy (it no longer does; `backups.md` already says an ad-hoc SAS has no access policy and that rotating the signing key is what ends it), and said that rotating the key first cannot be undone.
- `infra/compose/docker-compose.dev.yml`: the Keycloak comment no longer tells the reader to set `KC_HOSTNAME` and `GOTRUE_CALLBACK_URL` to the PC's LAN name for a phone. A phone on the local stack is NOT BUILT (IG chapter 06, section 6.8). Comment only, no change of behaviour.
- IG chapter 06, section 6.8: dropped the sentence that described the compose comment as telling the reader to set those two values; it now says the comment agrees.
- IG chapter 10 (clean up): the list of files the guide made now includes the generated `apps/mobile/android/` folder.
- B35, B38: the chat and trip live updates now reach the app from a real Realtime server, as proven on the local stack (the parsers accept Realtime's own message id).
- Console, member page: on a staff member, the warn, suspend and lift-of-a-suspension controls are offered to an admin only on a staff member (the server already refused a moderator); a moderator sees "Only an admin can warn or suspend a staff member." and no step. The step also stays hidden while the caller's role loads or if reading it fails.
- Console, sanctions page: on a staff member, the warn, suspend and lift-of-a-suspension controls are offered to an admin only; a moderator sees "Only an admin can warn or suspend a staff member." and no step. They also stay hidden while the caller's role loads or if reading it fails.

### Security

- B28 (03 §4.2 step 3): `publish_trip` refuses a route quote made for another departure (`invalid_input`
  `quote_mismatch`), so a quiet-hour quote can no longer publish a rush-hour trip with too short a drive.
- map-lab moves to maplibre-gl 6.4.1 (#43), which fixes GHSA-jrc7-96c5-q579 (critical, in the design tool
  only), and to puppeteer-core 25.16 with zod 4 (#68).
- The advisories disclosed in late October 2026 (#60): decode-uri-component 0.5.1, node-forge 1.4.1 and
  fast-uri 3.1.9 fixed; the braces and sprintf-js exceptions dropped as unused; zod 3, glob 13, minimatch and
  deepmerge accepted until 3 Dec 2026 with their reasons in `osv-scanner.toml`. This ends B04b's three
  exceptions of 2026-11-17. Three of those four were fixed later (the osv-december pass under "Changed").
- node-forge 1.4.3 (#70): four advisories against 1.4.1.
- The advisories of 1 Dec 2026, in development and build tooling: ws 7.5.14 and 8.23.0
  (GHSA-37g9-w4hg-h9qr), terser 5.51.4 (GHSA-6jpm-p5cq-9q44), minimatch 11.0.8 (GHSA-cf2h-pxjq-68xw,
  GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75) and node-forge 1.4.4 (GHSA-w73w-hhm4-q25p); no exception to the
  7-day rule.
- PostgreSQL 17.12's security release (two RLS bypasses among its fixes): the local and CI database runs
  `supabase/postgres:17.12.0.002`, with the Supabase CLI 3.4.0 that runs it (from 2.122.0, a major version;
  ADR 0001, ADR 0005). The CLI moves its whole local stack with it: GoTrue v2.198.0 (B09's two sign-in hooks run
  in it), PostgREST v16.6, Realtime v2.177.1, storage-api v1.98.8, edge-runtime v1.79.5, postgres-meta v1.0.0,
  supavisor 2.10.1 and studio 2026.11.23; the database, Edge Function, integration and sign-in suites ran on it.
  Realtime v2.177.1 no longer enforces the tenant's `max_joins_per_second` (upstream #2651); `tenant.ts` still
  writes it, to no effect, and its replacement waits for the student (01 §12, as built).
- map-lab (the design tool, never in the app) moves to ws 8.23.0 (GHSA-37g9-w4hg-h9qr) in its own lockfile; it
  replaces Dependabot #134, whose 8.23.1 was under 7 days old.
- Keycloak 26.8.2 (the local and CI identity provider, by digest in `infra/compose/images.lock`): the November
  security release, 33 CVEs fixed since 26.8.1, among them a stored XSS on the login page, a logout session
  takeover and account takeovers (the December advisory review).
- The advisories of 4 Dec 2026, in development tooling: glob 14.0.6 (GHSA-c6wh-w8c3-cv3g), also for Jest 29 and
  test-exclude 6 through three small patches, and minimatch 11.0.10 (GHSA-3924-r96c-gp9w); no exception to the
  7-day rule.
- vite 8.3.7 in the console's build tooling, for GHSA-p4f5-76q4-ffq7 (critical); osv refused every pull request
  until it moved.
- B38a: a member who blocked a driver, or whom a driver blocked, no longer reads that driver's live session row (its
  id, start and expiry). The live position was already refused by the `live:` join; now the session itself is hidden
  too, in both directions. The driver keeps the row of the driver's own trip.
- B16a: the staging and production `db` service now starts with `log_parameter_max_length=0` and `log_parameter_max_length_on_error=0`, so a slow-query or error line never prints a bind value (a coordinate, a name). `compose-guard` fails when either is missing or not 0, and `smoke.sh` reads both from the running server after a deploy and checks that no role or database overrides them.
- B16a: the staging and production database now logs queries slower than one second (`log_min_duration_statement=1000`) and DDL statements of its sessions, as 01 §14.1 asks. The Postgres image preloads `auto_explain` (10 s threshold), whose logged plans show bound values: `auto_explain.log_min_duration=-1` switches it off (and its parameter limit is 0). The db command keeps upstream's `log_min_messages=fatal`, so the image's init scripts, which set the database password with `ALTER USER`, are never logged; `deploy.sh` raises it to `log` for the `postgres` database after the init. `compose-guard` fails on a missing or different setting, and on a YAML merge key, an alias (except the shared `logging` block), `extends`, `include`, a second document or a service that is not a mapping, which Compose follows and the guard cannot read. The two `deploy.sh` blocks that hold a secret in their SQL (the Keycloak role, the Vault secrets) now also turn off slow-statement logging for their session. `compose-guard` also refuses `PGOPTIONS` and an `env_file` on the db service, and reads the wrapper `docker-compose.yml` that Compose loads (a bare include of the two stack files, nothing else). `smoke.sh` reads the settings from the running server as `postgres` and checks that nothing else overrides them per role or database.

### Removed

- B17: `EXPO_PUBLIC_GLITCHTIP_DSN` and its reader in the mobile app (no error-tracking server).
