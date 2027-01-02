# CoUSJ design, section 06: admin console

**Status:** design v1, Sun 27 Sep 2026. Written before any code.
**Precedence:** the brief (`00-brief-verbatim.md`) and its addendum (`00-brief-addendum-2026-10-07.md`, added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > this section > `research/*` and `PLAN.md` v4 (PLAN's weeks and hours are superseded; its task details, traps and spikes are reused here).
**Owns:** the staff web console: its stack, sign-in, session, MFA, pages, the admin RPC contracts it calls, its web-security headers, its hosting and its tests.
**Does not own:** table shapes (data-model section), state machines and the effects of each RPC on trips, bookings and money (domain-logic section `03-domain-logic.md`), the price formula (pricing section), the wallet ledger (wallet section), the report creation flow in the app (mobile section). Where this file needs something from them, it says so and lists the name under "New names proposed".
**Build tags** (same as `03-domain-logic.md` §0.2): **P1** foundations, **Core** Phase 2, **X1 … X7** Phase 4 extras (X1 photo + car, X2 traffic provider (live location and late arrival are Core since Thu 8 Oct 2026, S0-58), X3 pricing + Impact USJ, X4 ratings + reliability counts, X5 Urgence, X6 wallet, X7 comforts).
**Evidence tags:** [V] verified at the cited source (URLs in §18), [I] inferred, [U] unknown, to check in a spike.
**Integration pass (27 Sep 2026):** table, column and enum names follow section 02 (for example `holidays`, `disputes` with `dispute_decision`, `vehicle_review_status`, `moderation_action_kind`); the pricing RPC names are 02's; this file keeps ownership of every other `admin_*` contract. AC-10, AC-11, AC-13 and AC-15 were amended to match 02 and 03. Details: `00-DESIGN-INDEX.md` §6 and §11.
**Campus update (Fri 2 Oct 2026, S0-18 to S0-33):** v1 covers every USJ campus (S0-30), so AC-14 (one active campus) is withdrawn with its `single_campus_v1` error and the `campus.multi_enabled` setting; C07 now manages several active campuses (open or close one, edit its reference point, gates and geofence, see the trips per campus; AC-19); the Overview (C02) and Stats (C14) gain a campus filter and per-campus counts, so "per-campus breakdowns" leave the not-in-v1 list; no member role is shown to members and the console shows it only on the member detail, only if it is kept (S0-19, AC-20, OQ-C7); faculty is optional and member-entered (S0-20); new open questions OQ-C7 to OQ-C10 and requests RQ-11 to RQ-14.
**Alignment with 02 (Fri 2 Oct 2026, after the campus update):** C07 follows 02 §6.2.1: `geofence` is nullable ("Use a circle" saves null, OQ-C8 and RQ-11 (b) settled), `location` is the reference point (RQ-11 (a) done), the `code` rule is 02's CHECK, and `aliases` is editable; the Places `district` list is 02 §6.2.2's (RQ-12 done); the Lebanon box is 04 §2.2's (longitude 36.63); one campus-closing rule (AC-19 = §9.7: `campus_in_use` while future trips, active series or open pins exist); the member role is **not** on the member detail any more, only in Stats aggregates (02 §6.1.1 "counts through `admin_stats()`"; AC-20, OQ-C7).
**Identity rules, Fri 2 Oct 2026 (S0-34..S0-37):** the member detail (§9.5) gains a staff-only **Verified** block: whether the member shows the earned "✓ Verified" mark (S0-35: derived at read time by 03's rule, never stored) and why (the date of the last qualifying trip, or the first event that removed it), carried by `admin_get_user` as `verified` and the staff-only `verified_detail` (§10, New names); the sanction rules (§9.3) say that a warn, suspension or ban removes the mark until the next clean completed trip, and the evidence snapshot does not capture it; §1.1 and AC-20 drop "USJ verified" for every member (membership is the plain line "Signed in with a USJ account" in the app); the member role is stored for Stats totals only and stays out of every per-member page and DTO, so OQ-C7 is settled (S0-37; §9.14); faculty on the member detail is unchanged (S0-36 confirms S0-20 for riders); S0-34 (full names, "Maya K." on map chips and the stop list) concerns the app only, the console keeps `display_name`; new open question OQ-C11 (does a lift bring the mark back?). Cross-check of the same day: §9.3 and §9.5 cite 03 DL-19 and 02 §5.5 (`private.verified_state`), a driven trip counts only with at least one `completed` booking, the `verified_detail` keys are mapped to `verified_state`'s columns (New names), and OQ-C11 is marked as the same question as 03 OQ-14 (index OQ-ST-18).
**Verified as a milestone, Fri 2 Oct 2026 (S0-38):** the student clarified S0-35: "✓ Verified" is a milestone, like Instagram's check, not a score. It shows once a member has completed one ride, or one drive in which at least one passenger rode, and it stays for good: no-shows, late cancellations, late arrivals, reports, warnings, suspensions, bans and lifts never remove it. It is stored once (02's `profiles.verified_at`, set by the first qualifying completion and never cleared; 02 owns the name) instead of being derived at read time. So the member detail's Verified block (§9.5) shows the date it was earned or "No completed trip yet", and `admin_get_user` carries `verified` and the staff-only date `verified_on` in place of `verified_detail` and its `removed_*` keys (§10, New names); a sanction no longer touches the mark (§9.3), §1.1 and the evidence-snapshot note (§9.3) follow, the §9.5 acceptance shows Léa Azar keeping the mark after her confirmed no-show and Jad Tannous without it, and OQ-C11 is withdrawn. The identity-rules line above stays as the record of S0-35.
**Addendum, Wed 7 Oct 2026 (ADD-AUTH, ADD-SEC):** the Sign-out button also ends the IdP session through its end-session endpoint (§4.4; `VITE_IDP_END_SESSION_URLS`); the first admin is bootstrapped by `tid` + `oid`, never by e-mail (§5.7); §6.2's note on `wss://` is corrected (01 never listed it; 08 §16.3 now copies this section's block, which owns the console CSP); behind a WAF (01 §7.4) a response that is not JSON, or is `text/html`, shows the client error `edge_blocked` (§8.2), with a unit test. Verifier pass of the same day: `consoleAuthStorage` drops the provider tokens (§4.3, 08 §5.7); §4.4 records Keycloak's logout confirmation page; ZAP runs weekly and before every gate and release tag (§7.3, §13.4; 09 §5.4); the report photo uses `get-media-url`'s 10-minute URL (§9.3); RQ-6 is closed (§19); Precedence names the addendum.
**Live location in the core, Thu 8 Oct 2026 (S0-58):** the student moved live location, arrival detection and the late-arrival marks from the extra X2 into the core, so the build tags above give X2 the traffic provider only. The late-arrival contests (C04, §9.4), the geofence used for arrival (C07, §9.7), the late-arrival and arrival rule groups (C09, §9.9), the live-location switch and the demo timing profile (C10, §9.10) are Core, built in CON-8 (BUILD-STEPS B45, was B66; §14); CON-X2 keeps the traffic settings and the quota tile (§9.2, §9.10). `features.live_location` is the core privacy kill switch, ON from B38a; there is no new flag. The late-arrival refunds stay X6. Staff still never see a position (§1.1).

---

## 0. Reading guide

### 0.1 What to read first
- §1 gives the scope and the page map with each page's build tag.
- §2 is the list of hard rules. Every PR in `apps/console` is reviewed against it.
- §4–§6 are the security core (sign-in, authorization, headers). They are "read line by line together" PRs (APP-CONCEPT §2 workflow).
- §9 specifies every page: purpose, data, actions, rules, states, errors, acceptance checks.
- §10 is the RPC catalogue; §13 the test plan; §14 the ordered build steps.

### 0.2 Decisions taken in this section (APP-CONCEPT is silent or ambiguous)
| # | Decision | Why |
|---|---|---|
| AC-1 | Component library: **shadcn/ui** (Radix primitives + Tailwind CSS), themed only through CSS variables generated from a shared `packages/design-tokens` package that the UI design step fills from the USJ charte graphique | The component source is copied into our repo, so it can follow any charte exactly; Radix gives keyboard and screen-reader behaviour; no runtime CSS-in-JS, which keeps a strict CSP possible (§6.2). MUI, Ant Design and Mantine inject styles at runtime and would need a nonce on every style; React-Admin imposes its own data layer |
| AC-2 | The session lives **in memory only**. A reload or a new tab means signing in again, which is one click while the IdP session is alive | The brief's "no tokens in localStorage" goal, taken to its strict form; staff sessions should be short anyway |
| AC-3 | **App-level TOTP MFA is required for every staff action by default**, checked server-side through the JWT `aal` claim; the requirement is a database setting that only the database owner can turn off | We cannot assume USJ has Entra Conditional Access (it needs an Entra ID P1 licence per covered user [V]); Keycloak in the demo has no MFA unless configured. Fail-closed |
| AC-4 | The console uses **no Realtime**. Queues refresh by polling every 60 s while the tab is visible | Smaller attack surface; no private-channel policies for staff |
| AC-5 | Configuration follows section 01's classes: **build-time public `VITE_*` values** (API URL, publishable key, `APP_ENV`, the IdP end-session URLs; 01 class C1) and the **runtime public config** from `get_public_config()` (auth provider, environment banner, wallet mode; 01 class C4). No secret is ever in the build | One configuration model for the app and the console; the staging demo can switch the IdP (Keycloak ↔ our Entra test directory) without a rebuild |
| AC-6 | The CSP has **no `'unsafe-inline'`**. Runtime-injected `<style>` elements (Radix scroll lock) get a per-request nonce set by Caddy | ZAP flags `unsafe-inline` styles; Radix Dialog/Select inject a `<style>` through react-remove-scroll [V] |
| AC-7 | Moderators never browse chats. A report carries an **evidence snapshot** taken when it was filed; the full reported conversation is readable only through a report-scoped RPC that needs a reason and writes an audit row | Research 05 AC-13 (moderator curiosity); APP-CONCEPT retention (chats kept only when under report) |
| AC-8 | A suspension or ban **cancels the member's future trip occurrences and bookings that depart inside the sanction period** as system cancellations (no reliability mark, full refund). A trip already in progress finishes normally | A suspended driver must not carry passengers; a mark would leak the sanction onto ride cards |
| AC-9 | **Money decisions are admin-only.** Moderators resolve contests where no money is held (free rides, or before X6) | Separation of duties with the fewest roles (only `moderator` and `admin` exist) |
| AC-10 | A **manual fuel-price entry by an admin is approved on entry** (source URL mandatory, same hard checks as the feed). A "freeze on this table" option exists as the `pricing_settings.frozen_fuel_price_id` field (02), set through `admin_publish_pricing_settings` like every rule change | Every feed row already needs one admin approval (PLAN D68); the freeze field (02) covers a feed incident without skipping approvals |
| AC-11 | **Manual wallet adjustments exist but are exceptional** (02 `wallet_adjustments`, 03 `admin_wallet_adjustment`, 08 §10.8): admin, step-up, reason, a balanced `admin_adjust` journal, and a **different** admin approves above `wallet.adjust_second_approval_minor` (US$20). Every other money action is release / refund / split on a disputed hold and retry / refund on a blocked release | The console never edits a balance directly; a correction is always a new balanced journal (integration pass: 02, 03 and 08 already had it) |
| AC-12 | The **Stats page is created in X3** with the Impact USJ block only ("added right after pricing", APP-CONCEPT §2); **X7 adds the operational metrics** ("the admin stats page", APP-CONCEPT §5) | Resolves the two APP-CONCEPT mentions |
| AC-13 | The **vehicle review queue ships with X3** (section 02 tags `vehicle_review_status` and the `review_*` columns X3): the review exists only to stop inflated consumption values from raising cost shares, and v1 has no car photo (section 01 §11) | Integration pass: 02's tag wins; before X3 a car's consumption value has no effect |
| AC-14 | **Withdrawn by the campus update (Fri 2 Oct 2026, S0-30): v1 serves every active campus**, so nothing refuses a second active campus; the `single_campus_v1` error and the `campus.multi_enabled` setting are removed (03 §1.6 retires the key). The text as written on 27 Sep, kept as the record: "v1 cannot activate a second campus (`single_campus_v1`) while the setting `campus.multi_enabled` is false (the default in every environment we run); other campus rows can be prepared inactive. The critic pass added the setting so B47's second-campus proof can activate a fixture campus in a test database without contradicting this rule" | Was: APP-CONCEPT v1 scope (CST only). Now: APP-CONCEPT §1 amended (every USJ campus); the brief's "support du multi-campus" is met in v1 |
| AC-15 | **Holidays and closures are admin-managed `holidays` rows (02, Core).** Saving one follows section 03 §3.2: occurrences already materialised on that date **with no booking** are cancelled (reason `holiday`, no mark) and drivers of **booked** occurrences get `trip.holiday_prompt`; cancelling the booked ones too is an explicit, previewed option of the same dialog (`p_cancel_booked`) | Repeating trips skip holidays (APP-CONCEPT §2); a surprise cancellation would strand passengers, but a security closure must be able to clear the day |
| AC-16 | User search is **exact e-mail or a name fragment of at least 3 characters, at most 20 results**, rate-limited, and audited with the ids returned. There is no user list | APP-CONCEPT: "no profile browsing or member directory" |
| AC-17 | A separate **`wallet.withdrawals_paused`** incident switch (admin, audited, default off) | The kill switch keeps withdrawals open (03 DL-15); a ledger incident still needs a way to stop money leaving |
| AC-18 | Rules and settings are edited **generically from a settings registry stored in the database** (`value_schema` per key), so bounds exist once, server-side | Avoids a second copy of every bound in the console |
| AC-19 | **Several campuses are active at once** (campus update, Fri 2 Oct 2026). Opening or closing a campus is an admin edit in C07 (`active`), with a reason and an audit row, never code. Closing one refuses with `campus_in_use` while it still has future trip occurrences, active series or open passenger pins (the one rule, §9.7; aligned 2 Oct 2026, was "future trips" only), so drivers and passengers end them first under the normal rules; a temporary closure is a `closure` row of the calendar with that `campus_id` (§9.8). The Overview and Stats take an optional campus filter (null = every campus) | S0-30: "the campuses table holds the list; opening or closing a campus is configuration" |
| AC-20 | **The member role is never shown to members.** The console shows the member role (02 `profiles.badge`: student, teacher, PSG) **only as aggregates on Stats** (§9.14, through `admin_stats()`); the role is stored for these totals only (S0-37, Fri 2 Oct 2026; OQ-C7 settled). No page shows one member's role: not the member detail (§9.5), not `UserChip`, not a report (aligned with 02 §6.1.1 on 2 Oct 2026; the first campus-update text also showed it on the member detail). `UserChip` shows no role and no faculty | S0-19 (no role shown to members; its "USJ verified" for everyone is retired by S0-35, Fri 2 Oct 2026); S0-37 (the role stored for console totals only); 02 §6.1.1 ("admins read it only as counts through `admin_stats()`"); the brief's role-based access is met by `moderator` and `admin` (§5) |

---

## 1. Scope, users and page map

### 1.1 Who uses it
| Actor | How they get the role | What they do |
|---|---|---|
| **Moderator** | `user_roles.role = 'moderator'`, granted by an admin in the console (audited) | Reports, warnings and suspensions, reliability contests without money, vehicle review (X1), user look-up, stats |
| **Admin** | `user_roles.role = 'admin'`; the first one is inserted by the deployment script (§5.7); later ones by another admin | Everything a moderator does, plus bans, roles, campuses, places, the calendar, rules, settings, pricing (X3), wallet (X6), the audit log |
| Member (student, teacher, PSG) | — | Cannot use the console. Signing in shows "No access" and writes an audit row |

The member role (student / teacher / PSG, 02 `profiles.badge`) grants nothing here and is never shown to members (S0-19, AC-20): in the app no member carries a role; USJ membership is stated once as plain text ("Signed in with a USJ account"), and the only mark is the earned "✓ Verified" (a milestone: one completed ride, or one drive in which someone rode, kept for good; S0-35, S0-38), which staff see with the date it was earned on the member detail (§9.5). The brief's « contrôle des droits d'accès selon les rôles » is met by the two staff roles above. Staff are ordinary members too; their member actions in the mobile app are unchanged.

### 1.2 What the console is not
- Not a member directory, not a chat reader, not a live map (no position is ever stored, research 09 "admins get no access to positions").
- Not a balance editor (AC-11), not a data-export tool (CSV is a later version), not a mass-messaging tool.
- Not a bypass: it holds no service key and calls the same API as the app (§5.2).

### 1.3 Page map
**Section 13 locked (Fri 16 Oct 2026, S0-140):** the console's UI is settled by S0-135 to S0-139 (sidebar, "needs you" Overview, the Decide panel on reports, members and vehicle review, the campus map preview, automatic fuel prices).
| ID | Page | Route | Roles | Tag | Section |
|---|---|---|---|---|---|
| C01 | Sign-in, callback, MFA, no access | `/login`, `/auth/callback`, `/mfa`, `/no-access` | all | **Core** (built in P1) | §9.1 |
| C02 | Overview | `/` | moderator, admin | **Core** (with the campus filter and the per-campus trips tile); tiles added by X1, X2, X3, X6 | §9.2 |
| C03 | Reports and moderation | `/reports`, `/reports/:id` | moderator, admin | **Core**; X1 adds photo removal, X4 rating-sourced reports, X5 Urgence-sourced reports, X7 group-chat evidence | §9.3 |
| C04 | Contests (disputes) | `/contests`, `/contests/:id` | moderator, admin | **Core** (no-show and late-arrival contests; late arrival since S0-58, was X2); X6 money outcomes and payment disputes | §9.4 |
| C05 | Users | `/users`, `/users/:id` | moderator (limited), admin | **Core**; X1 vehicle, X4 ratings, X6 wallet link | §9.5 |
| C06 | Staff and roles | `/staff` | admin | **Core** | §9.6 |
| C07 | Campuses and places | `/campuses`, `/campuses/:id` | admin (moderator read) | **Core** (every campus: open or close, reference point, gates, geofence editing, trips per campus; the geofence used for arrival since S0-58, was X2); X7 named landmarks | §9.7 |
| C08 | Calendar (holidays and closures) | `/calendar` | admin (moderator read) | **Core** | §9.8 |
| C09 | Rules | `/rules` | admin (moderator read) | **Core** (incl. the late-arrival and arrival groups since S0-58, were X2); X6 money groups | §9.9 |
| C10 | App settings | `/settings` | admin | **Core** (incl. the live-location switch and the timing profile since S0-58, were X2); X2 traffic; X5 emergency numbers; X7 feature flags | §9.10 |
| C11 | Audit log | `/audit` | admin | **Core** | §9.11 |
| C12 | Cost sharing (pricing) | `/pricing` | admin | **X3** | §9.12 |
| C13 | Vehicle review | `/vehicles/review` | moderator, admin | **X3** (AC-13) | §9.13 |
| C14 | Stats and Impact USJ | `/stats` | moderator, admin | **X3** (Impact USJ block), **X7** (operational metrics); both with the campus filter | §9.14 |
| C15 | Wallet: overview, kill switch, limits | `/wallet` | admin | **X6** | §9.15 |
| C16 | Wallet: disputes and blocked releases | `/wallet/disputes` | admin | **X6** | §9.16 |
| C17 | Wallet: ledger explorer | `/wallet/ledger` | admin | **X6** | §9.17 |

A page exists in the code only once its build step has merged (§14). Inside a page, a group whose feature flag (`features.*`, 03 §1.6) is off is not rendered.

---

## 2. Hard rules (every console PR is checked against these)

| # | Rule | Checked by |
|---|---|---|
| R-1 | The console holds **only the publishable key** and the staff member's own JWT. No `service_role` or secret key, ever | CI scans `dist/` for `service_role`, a secret key (`sb_secret_` and at least 8 key characters) and JWT-shaped strings (§13.4) |
| R-2 | **Every write goes through an `admin_*` RPC.** No `insert`, `update`, `delete` or `upsert` call from the console on any table | Semgrep rule on `apps/console` (`.from(...)` followed by `.insert`, `.update`, `.delete` or `.upsert`) + pgTAP: as the admin persona, a direct write on each table fails |
| R-3 | **Every decision needs a reason** (10–500 characters after trim), stored in `audit_log` and on the entity. The internal reason is never shown to the affected member | pgTAP per write RPC: empty or short reason → `reason_required` |
| R-4 | Every write RPC and every sensitive read RPC **writes one `audit_log` row in the same transaction** (§5.6) | pgTAP per RPC: one audit row with the expected `action` |
| R-5 | **No token, user id, search term or other personal data in `localStorage`, `IndexedDB`, cookies, the URL query string or logs**. `sessionStorage` holds only the PKCE code verifier, during the redirect | Playwright storage assertions (§13.3); Semgrep bans `localStorage`, `indexedDB`, `document.cookie` in `apps/console` |
| R-6 | **No HTML rendering of data.** No `dangerouslySetInnerHTML`, no `innerHTML`, no Markdown rendering; links built from data allow `https:` only and open with `rel="noopener noreferrer"` | Semgrep; XSS fixtures (§13.4) |
| R-7 | The CSP has no `'unsafe-inline'` and no `'unsafe-eval'` in any directive | Header test (§13.4) |
| R-8 | The console never shows a coordinate of a member (pins, stops of a member's home, positions). Only campus and place coordinates (public places) appear | DTO review + Playwright text scan for coordinate patterns on report and contest pages |
| R-9 | Amounts are integers in minor units (US cents) end to end; formatting happens only in `MoneyText` | TypeScript type `Minor = number & { __minor: true }`; unit tests |
| R-10 | Times are stored UTC and displayed in **Asia/Beirut**, labelled "Beirut" | `DateTime` component is the only formatter; unit tests around the DST dates in 03 §1.5 |
| R-11 | Staff cannot act on themselves, on a report or contest they are a party to, or (moderators) on another staff member | pgTAP (`self_action_forbidden`, `involved_party`) |
| R-12 | English only, every string an i18n key (`console.*`), so French and Arabic can be added later | i18n key-completeness check in CI |
| R-13 | Wording: the amount a passenger pays is a **"cost share"**, never a "fare" or "tariff" (Law 243/2012 concern, research 07 §157) | Copy review; Semgrep string rule on `fare` and `tariff` in `apps/console/src/locales` |
| R-14 | While the wallet provider is the MockWallet, **every console page shows the « MODE TEST » banner** | Playwright |
| R-15 | No page shows data the role may not see; the server decides, the UI only hides | pgTAP role matrix (§13.1) is the authority; UI tests are secondary |
| R-16 | No new dependency without a licence line and a reason in the PR (PLAN §4.3 matrix) | PR template |

---

## 3. Stack and project layout

### 3.1 Libraries (pin the latest stable at scaffold time; versions checked 27 Sep 2026)
| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript, `strict: true`, `noUncheckedIndexedAccess: true` | Same `tsconfig` base as the mobile app |
| UI runtime | React 19 (19.3 is current [V]) | |
| Build | Vite (8.3.x is current [V]) | `build.modulePreload.polyfill = false` (no inline script); `html.cspNonce` set (§6.2) |
| Routing | React Router (data router, `createBrowserRouter`) [I] | One lazy chunk per page |
| Server state | TanStack Query v5 [I] | No persistence plugin; cache cleared on sign-out |
| Forms | react-hook-form + zod | Zod schemas from `packages/schemas`; settings forms build zod from `value_schema` (§11) |
| Components | shadcn/ui (Radix + Tailwind CSS v4 [I]) | Added with `shadcn@latest init -t vite` [V]. Components allowed: button, input, textarea, label, select, checkbox, switch, radio-group, dialog, alert-dialog, sheet, dropdown-menu, tabs, table, badge, card, alert, tooltip, popover, calendar, separator, skeleton. **Banned:** `scroll-area` (needs `'unsafe-inline'` styles [V, secondary]) and `sonner` (injects a stylesheet at runtime [I]); toasts use our own `Toaster` on `@radix-ui/react-toast` |
| Tables | TanStack Table v8 [I] | Server-side pagination only |
| Icons | lucide-react | |
| Dates | date-fns + `@date-fns/tz` [I] | Only inside `DateTime` and `DateInput` |
| i18n | i18next + react-i18next, locale `en` only | Same library as the mobile app |
| API | `@supabase/supabase-js` v2 through `packages/api-client` (`admin.*` functions, typed from `supabase gen types`) | The console never calls `supabase.rpc` directly from a page |
| Error tracking | None (*amended Fri 18 Dec 2026, ADR 0017: no error-tracking server and no `@sentry/*` package; the console wires none*) | A failure shows through the `ops-health` and watchdog checks of section 01 §14.4, never through an event sent from a browser |
| Tests | Vitest + React Testing Library; Playwright + `@axe-core/playwright` | §13 |

*Amended Wed 11 Nov 2026 (B18, ADR 0009):* the scaffold pins React 19.2.3, the app's version under Expo SDK 57, and React Router 7.18 (React Router 8 needs React 19.2.7, and the workspace keeps one React). The theme imports `@cousj/design-tokens/tokens.css` directly in `src/index.css` instead of a generated copy in `src/theme/` (§3.2). Until our own Semgrep rules exist, R-2, R-5 and R-6 are ESLint rules on `apps/console/src` (`packages/config/eslint.js`, `consoleRules`), with tests in `tools/ci/eslint-config.test.ts`. *(Amended Thu 17 Dec 2026, B18b: R-2 also has its Semgrep rule, `security/semgrep/rules/console-table-write.yaml`, which follows a write split from its `.from(...)` chain across statements, with fixtures in `security/semgrep/tests/` that `tools/ci/semgrep.ts` runs with `semgrep --test`; R-5 and R-6 stay ESLint rules; the logical-class lint now reads class strings in `cva(...)`, `cn(...)`, `clsx(...)`, `twMerge(...)` and in constants and properties named for their classes.)*

### 3.2 Layout in the monorepo
```
apps/console/
├─ index.html                 # <meta property="csp-nonce"> comes from Vite html.cspNonce
├─ public/robots.txt          # Disallow: /
├─ scripts/inject-nonce.mjs   # post-build: CSP_NONCE → {{placeholder "http.request.uuid"}} in dist/index.html
├─ src/
│  ├─ main.tsx                # validates config, sets the style nonce, loads get_public_config(), mounts the router
│  ├─ config.ts               # zod-validated VITE_* values (§7.2)
│  ├─ auth/                   # consoleAuthStorage, AuthProvider, RequireStaff, idle timer, MFA screens
│  ├─ api/                    # thin hooks over packages/api-client (useReports, useApplySanction…)
│  ├─ components/             # shell + shared components (§8.2); ui/ holds the shadcn copies
│  ├─ pages/                  # one folder per page in §1.3
│  ├─ locales/en/console.json
│  └─ theme/tokens.css        # generated from packages/design-tokens
├─ e2e/                       # Playwright specs (§13.3)
└─ vite.config.ts
packages/design-tokens/       # colours, type scale, radii, spacing from the USJ charte (UI design step); emits CSS variables for the console and a TS object for the mobile app
packages/schemas/             # zod schemas shared with the app and Edge Functions
packages/api-client/          # typed wrappers; admin.* lives in src/admin/
```

### 3.3 Branding
- Colours, fonts and the logo come from the USJ charte graphique requested in the e-mail (APP-CONCEPT §2 "Brand"). Until it arrives, `design-tokens` holds neutral placeholders; no page hard-codes a colour (Tailwind classes use the CSS variables only).
- Fonts are self-hosted from `apps/console/public/fonts` (CSP `font-src 'self'`), only if the charte's licence allows web embedding; otherwise a free fallback chosen in the UI design step.
- Product name in the shell: "CoUSJ Console". An environment badge sits next to it (§8.1).

---

## 4. Authentication, session and MFA

### 4.1 Same IdP as the app
- The console signs in through **the same Supabase Auth provider as the mobile app**: Keycloak `usj-dev` (local, staging), our own free Entra test directory (staging, demo), USJ Entra (production). The provider id is read at start-up from `the `auth.provider` row of `get_public_config()`` (section 01 class C4), exactly as the app does, so switching the staging demo to the Entra test directory needs no rebuild.
- No new IdP registration is needed: the IdP redirects to Supabase Auth's callback, which then redirects to the console. Only the **Supabase redirect allow-list** gains the console's callback URL (section 01 already lists `https://console.<domain>/auth/callback` in `ADDITIONAL_REDIRECT_URLS`; locally add `http://localhost:5173/auth/callback` and `http://localhost:8088/auth/callback`) [I, standard Supabase OAuth flow].
- Scopes: `openid profile email`, the same as the app. No Microsoft Graph permission.

### 4.2 Sign-in flow
1. `/login` shows one button, "Sign in with your USJ account". No password field exists in the console.
2. Click → `supabase.auth.signInWithOAuth({ provider, options: { redirectTo: origin + '/auth/callback', scopes: 'openid profile email' } })` with the client created with `flowType: 'pkce'`.
3. `/auth/callback?code=…` → `supabase.auth.exchangeCodeForSession(code)` → `history.replaceState` removes `code` from the URL at once.
4. `admin.whoami()` (§10) returns `{ user_id, display_name, roles, account_status, aal, mfa: { required, enrolled }, environment, wallet_provider, flags }`.
5. Routing:
   - `roles` empty → `/no-access` ("This console is for CoUSJ moderators and administrators."), sign out, audit `console.access_denied`.
   - `account_status` ≠ `active` → `/no-access` with "Your staff access is paused while your account is restricted.", sign out.
   - `mfa.required` and `aal` = `aal1` → `/mfa` (enrol if `enrolled` is false, else challenge).
   - otherwise → `admin.sessionStart()` (audit `console.session_start`) → `/`. There is no deep-link restore after sign-in in v1: the IdP redirect is a full page load, and keeping the target would need storage or a URL parameter.
6. Any RPC error `mfa_required` later (for example after a factor was removed) → `/mfa`.
   - As built (B20): while a dialog shows `mfa_required` or `reauth_required`, the console stays on it (no redirect, the page keeps its rows) so the typed reason is not lost. The server still refuses every call, and the idle and 8-hour timers (§4.4) still apply.

### 4.3 Token storage (R-5)
```ts
// apps/console/src/auth/consoleAuthStorage.ts
const memory = new Map<string, string>();
const isVerifier = (k: string) => k.endsWith('-code-verifier');
const dropProviderTokens = (v: string) => { const s = JSON.parse(v); delete s.provider_token; delete s.provider_refresh_token; return JSON.stringify(s); }; // 08 §5.7
export const consoleAuthStorage = {
  getItem: (k: string) => isVerifier(k) ? sessionStorage.getItem(k) : memory.get(k) ?? null,
  setItem: (k: string, v: string) => { isVerifier(k) ? sessionStorage.setItem(k, v) : memory.set(k, dropProviderTokens(v)); },
  removeItem: (k: string) => { isVerifier(k) ? sessionStorage.removeItem(k) : memory.delete(k); },
};
createClient(cfg.apiUrl, cfg.publishableKey, { auth: {
  flowType: 'pkce', storage: consoleAuthStorage, storageKey: 'cousj-console-auth',
  persistSession: true,       // "persisted" into memory only
  autoRefreshToken: true, detectSessionInUrl: false } });
```
- The PKCE verifier is stored under `{storageKey}-code-verifier` [V, secondary] and must survive the redirect, so it alone goes to `sessionStorage` (per tab, same origin). The callback removes it after the exchange, whatever the outcome.
- The session (access and refresh token) never leaves memory. A reload loses it: the user clicks "Sign in" again, and the IdP's own session makes it a single redirect.
- **Provider tokens discarded (added Wed 7 Oct 2026, ADD-AUTH):** `setItem` parses the session JSON and deletes `provider_token` and `provider_refresh_token` before it stores the session in memory (`dropProviderTokens` above), and the sign-in code drops them from the in-memory result of the code exchange (08 §5.7; unit test T-AUTH-UNIT-02 covers the console).
- No `BroadcastChannel` or `postMessage` sharing between tabs; each tab signs in on its own.
- **Note as built (Thu 17 Dec 2026, B19 part 3):** supabase-js 2.118 keeps a PKCE verifier per sign-in flow (`{storageKey}-flow-<32 hex>-code-verifier`), an index of the pending flows (`{storageKey}-flows-code-verifier`) and the fixed `{storageKey}-code-verifier`, which mirrors the newest flow. `consoleAuthStorage` sends exactly these three key shapes of `cousj-console-auth` to `sessionStorage` (not any key ending in `-code-verifier`), and its `clearVerifiers()` removes all of them for the callback. The flow id rides on the redirect only with `experimental.appendPkceFlowIdToRedirects`, which the console leaves off, so the callback's exchange reads the fixed key. With `persistSession: true` supabase-js also opens a `BroadcastChannel` named after the storage key and posts every auth event with the whole session (provider tokens included), so `createConsoleClient` closes that channel at once; `apps/console/src/api/client-auth.test.ts` checks all of this against the real library.

### 4.4 Session lifetime
| Rule | Value | Behaviour |
|---|---|---|
| Idle timeout | 15 min without `pointerdown` or `keydown` | A dialog at 13 min: "You will be signed out in 2 minutes" with "Stay signed in"; at 15 min `signOut({ scope: 'local' })`, clear the query cache, go to `/login?reason=idle` |
| Absolute lifetime | 8 h from `admin.sessionStart()` | Same sign-out, `reason=expired` |
| Sign-out button | at the foot of the sidebar; under 1024 px in the top bar, below the sections while the menu is open (look B, Sun 27 Dec 2026) | `signOut({ scope: 'local' })` revokes this session's refresh token [I]; cache cleared; then the browser goes to the IdP's end-session endpoint with `post_logout_redirect_uri=https://<console-host>/login`, so the next person at a shared staff PC meets the sign-in page, not the last person's Microsoft session (amended Wed 7 Oct 2026, ADD-AUTH). Entra: `https://login.microsoftonline.com/<tid>/oauth2/v2.0/logout` (USJ's tenant metadata publishes this `end_session_endpoint` [V]); the post-logout URI must be a registered redirect URI [V, https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc], which 01 §8.3 and §8.4.1 item 3 add. Keycloak: the realm's `…/protocol/openid-connect/logout` with `client_id=cousj-supabase` and the URI in the client's valid post-logout redirect URIs (01 §8.2) [I]. Without `id_token_hint` (the console holds no Keycloak ID token: GoTrue hands the client only the provider's access token, which §4.3 drops), Keycloak 18 and later show a logout confirmation page, and the user presses **Logout** before the redirect to `/login` [V, secondary, https://forum.keycloak.org/t/logging-out-with-oidc-post-redirect-uri-and-client-id/19343]; this is accepted, since Keycloak is the test IdP and never runs in production (01 §3). Entra may ask which account to sign out, because no `logout_hint` is sent, then redirects [V, https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc] (added Wed 7 Oct 2026, ADD-AUTH). The URL for the current `auth.provider` comes from the build-time variable `VITE_IDP_END_SESSION_URLS` (JSON, one URL per provider). The idle and absolute time-outs keep the local sign-out only |
| Role revoked or account suspended | effective at the next RPC | `private.require_staff` reads `user_roles` and the account status live, so revocation is instant (research 05, ASVS 8.3.2) |

`reason` is one of `idle`, `expired`, `signed_out`, `denied`: a code, never personal data.

### 4.5 MFA
- **Mechanism:** Supabase Auth TOTP. `mfa.enroll({ factorType: 'totp' })` returns an SVG QR code that we show as a `data:` image, plus the secret for manual entry [V]; then `mfa.challenge` and `mfa.verify` [V]. After verification the JWT carries `aal = 'aal2'` [V]. `getAuthenticatorAssuranceLevel()` tells the UI whether a challenge is needed (`currentLevel` / `nextLevel`) [V]. On self-host, TOTP is on by default through `GOTRUE_MFA_TOTP_ENROLL_ENABLED` and `GOTRUE_MFA_TOTP_VERIFY_ENABLED` [V, secondary]. Whether MFA works for users who signed in through an OAuth/OIDC provider is not stated in the docs [U]: **spike S-CON-1 in CON-2** proves it with Keycloak; the `amr` claim lists `oauth` as a method [V].
- **Server enforcement:** `private.require_staff` (§5.2) refuses with `mfa_required` when `auth.jwt()->>'aal'` is not `aal2`, unless the database setting `app.staff_mfa_required` is `off`. Missing setting = on (fail-closed). Only the database owner can change it (`alter database postgres set app.staff_mfa_required = 'off'`), never the console.
- **Enrolment screen (`/mfa`):** QR image, "Can't scan? Enter this key" with the secret in a monospace block, a 6-digit input (`inputmode="numeric"`, `autocomplete="one-time-code"`), "Verify". The friendly factor name is "CoUSJ console". A staff member has at most one verified factor in v1.
- **Challenge screen:** the 6-digit input only. Supabase rate-limits verification attempts [I]; after an error, the UI shows "Code not accepted. Check your phone's clock and try again."
- **Lost authenticator:** no self-service reset in v1. Runbook `RB-MFA-RESET`: STI deletes the factor and the person’s sessions with database access and writes an `audit_log` row by hand (`mfa.reset`, with the ticket number as the reason); the staff member enrols again at next sign-in.
- *As built, 24 Dec 2026:* `private.require_staff` also reads what still stands: a verified TOTP factor where MFA is asked (else `mfa_required`) and the token’s `auth.sessions` row (else `reauth_required`), so a removed factor or a sign-out ends staff access at once.
- **Production recommendation (in the deployment guide):** STI also requires MFA at the IdP for staff accounts (Entra Conditional Access, which needs Entra ID P1 for covered users, or security defaults [V]). If STI confirms that in writing, they may set `app.staff_mfa_required = 'off'` to avoid double prompts. In the Keycloak demo realm, a "Condition – user role" sub-flow can require OTP for staff realm roles [V, secondary], but app-level TOTP already covers the demo.

### 4.6 Error states
| Case | Screen text (i18n key) | Audit |
|---|---|---|
| IdP returns an error (`error` in the callback URL) | "Sign-in was cancelled or failed. Try again." (`auth.callback_failed`) | none (no user) |
| Code verifier missing (callback opened in another tab) | "Start the sign-in again from this tab." (`auth.verifier_missing`) | none |
| Not staff | §4.2 step 5 | `console.access_denied` |
| Staff but restricted | §4.2 step 5 | `console.access_denied` (`diff.cause = 'account_inactive'`; a member with no role: `not_staff`; at most one row per member per 10 minutes; amended Tue 15 Dec 2026, B19: `cause`, since `reason` is the audit row's own column) |
| A `VITE_*` value missing or invalid, or `get_public_config()` unreachable | Full-page "Console configuration error" (or "Service unavailable, retry") with no detail | none |

---

## 5. Authorization

### 5.1 Permission matrix
| Capability | Moderator | Admin |
|---|---|---|
| Sign in, Overview | ✅ | ✅ (+ admin tiles) |
| Reports: queue, take, view evidence, view the reported conversation (reason, audited) | ✅ | ✅ |
| Dismiss, escalate a report | ✅ | ✅ |
| Reopen a closed report | ❌ | ✅ |
| Warn; suspend 7 or 30 days; lift a suspension | ✅ (not on staff) | ✅ |
| Ban; lift a ban | ❌ (escalates instead) | ✅ |
| Remove a profile or vehicle photo (X1) | ✅ | ✅ |
| Security-cancel a trip occurrence or series | ✅ | ✅ |
| Resolve a contest with **no money held** | ✅ | ✅ |
| Resolve a contest or payment dispute **with money held** (X6) | ❌ (read-only) | ✅ |
| User search and detail | ✅ (no e-mail shown) | ✅ (e-mail shown) |
| Staff list, grant and revoke roles | ❌ | ✅ |
| Campuses, places, calendar | read | ✅ |
| Rules | read | ✅ |
| App settings | ❌ | ✅ |
| Cost sharing / pricing (X3) | ❌ | ✅ |
| Vehicle review (X1) | ✅ | ✅ |
| Stats (X3, X7) | ✅ | ✅ |
| Wallet pages (X6) | ❌ | ✅ |
| Audit log (all) | ❌ | ✅ |
| Audit trail of one report, contest, vehicle or user they can open | ✅ | ✅ |

`admin` implies `moderator` (02 §5.2 `private.has_role(uid, role)`).

### 5.2 Server enforcement
- **The console is an ordinary API client.** It calls PostgREST with the publishable key and the staff member's JWT. RLS stays enabled on every table; the console has no bypass other than the audited `admin_*` functions below.
- **Reads** go through `admin_*` RPCs that return exactly the fields the page needs (a DTO). They are `SECURITY DEFINER` because they deliberately cross user boundaries; each one starts with `private.require_staff(...)`, returns minimal fields, and audits sensitive reads (§5.6). The only tables the console selects directly are public configuration that every member can already read under RLS: `campuses`, `places`, `calendar_exceptions`.
- **Writes** go only through `admin_*` RPCs (R-2). No staff `insert`/`update`/`delete` RLS policy exists on any table.
- **Template** (extends 03 §1.1; POST only, `revoke … from public, anon`, `grant … to authenticated`, `set search_path = ''`):
```sql
create or replace function private.require_staff(p_min_role public.staff_role)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  -- section 02 §5.2: has_role is true only for a member in good standing (so a suspended
  -- or banned staff member is refused) with a live user_roles row; admin implies moderator
  if v_uid is null or not private.has_role((select auth.uid()), p_min_role) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if coalesce(current_setting('app.staff_mfa_required', true), 'on') <> 'off'
     and coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2' then
    raise exception using errcode = 'PT403', message = 'mfa_required', hint = 'errors.mfa_required';
  end if;
  return v_uid;
end $$;

create or replace function public.admin_dismiss_report(p_report_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := private.require_staff('moderator'); v_r public.reports;
begin
  perform private.require_reason(p_reason);             -- trim, 10..500 chars → 'reason_required'
                                                        -- as built, 23 Dec 2026: an e-mail, phone, coordinate or token → 'invalid_input' {reason, personal_data}
  select * into v_r from public.reports where id = p_report_id for update;
  if not found then raise exception using errcode='PT404', message='not_found'; end if;
  if v_r.status <> 'in_review' then                    -- report_status enum of section 02
    raise exception using errcode='PT409', message='invalid_state',
      detail = json_build_object('state', v_r.status, 'allowed', array['in_review'])::text; end if;
  if v_r.escalated_at is not null and not private.has_role((select auth.uid()), 'admin') then
    raise exception using errcode='PT403', message='forbidden'; end if;
  perform private.assert_not_involved(v_actor, 'report', p_report_id);   -- 'involved_party'
  update public.reports set status = 'dismissed', closed_by = v_actor, closed_at = now(),
         resolution_reason = btrim(p_reason) where id = p_report_id;
  perform private.audit(v_actor, 'report.dismiss', 'report', p_report_id::text,
         jsonb_build_object('status', jsonb_build_array(v_r.status, 'dismissed')), btrim(p_reason));
  perform private.emit('report.reviewed', v_r.reporter_id, '{}'::jsonb, 'report.reviewed:' || p_report_id, now());
  return private.report_dto(p_report_id, v_actor);     -- builds the role-filtered DTO
end $$;
revoke all on function public.admin_dismiss_report(uuid, text) from public, anon;
grant execute on function public.admin_dismiss_report(uuid, text) to authenticated;
```
- `admin_whoami()` is the one exception: callable by any authenticated user and before MFA, because the console needs it to route. It returns no data about anyone else.

### 5.3 Separation-of-duty and conflict rules
| Rule | Error |
|---|---|
| No action targets the actor's own account (sanction, lift, role, contest) | `self_action_forbidden` |
| No action on a report, contest or trip where the actor is the reporter, the target, the driver or a passenger *(as built Fri 18 Dec 2026, B40 L1: for a sanction (preview, warn, suspend, lift) the actor is a party to the member when they filed a report naming them in the last `moderation.involved_report_days` (90) days, or share a trip with them (driver or live passenger, not cancelled) departing no earlier than `moderation.involved_ride_days` (30) days ago, a ride still to come included; another staff member acts instead)* | `involved_party` |
| A moderator cannot sanction or lift a sanction on a staff member, nor take or dismiss a report about one *(as built Thu 17 Dec 2026, B40 review M1: the target holds any `user_roles` row, a suspended moderator included; after the party checks, before the state is read; escalating and releasing stay open to the moderator, so the way out is "escalate to an admin")* | `forbidden` |
| Ban and lift-ban need `admin` | `forbidden` |
| Any action on held money needs `admin` | `forbidden` |
| The last admin cannot be revoked (count of admins with an active account must stay ≥ 1) | `last_admin` |
| Roles are granted only to active members (not suspended, banned or deleting) | `target_not_active` |

### 5.4 Reasons and messages to members
- `p_reason` (mandatory, 10–500 characters): internal, stored on the entity and in `audit_log`, visible to staff only.
- `p_user_message` (optional, ≤ 300 characters, plain text): shown to the affected member in the in-app notification, next to a fixed category text. Push lock-screen text stays generic (03 §1.7).
- Every reason dialog offers **quick-pick templates** per action (for example "Matches the IPT table and one news source" for a fuel approval) that fill the textarea and remain editable. Templates live in `locales/en/console.json`.
- Textareas use `autocomplete="off"` and `spellcheck="true"`.

### 5.5 Idempotency
- Every console mutation that creates a record or moves money takes `p_client_request_id uuid`, generated when the dialog opens and reused on retry (03 §1.4 `private.idem_begin` / `idem_finish`).
- Settings saves use `expected_version` per key instead; a mismatch raises `version_conflict` and the form reloads the current values with a banner "Someone saved these settings while you were editing. Review and save again."
- Buttons are disabled while their mutation is pending.

### 5.6 Audit contract
- Every write RPC calls `private.audit(actor, action, entity, entity_id, diff, reason)` (03 §1.7) in its own transaction. `diff` holds `{field: [before, after]}` for changed fields only, with **no message bodies, e-mails, free-text report details or coordinates** (campus and place coordinates are allowed; they are public places).
- Sensitive reads are audited too: `report.view`, `report.conversation_view`, `dispute.view`, `user.search`, `user.view`, `search_flag.view`, `ledger.view`, `audit.view`.
- `user.search` stores `{mode, query_length, result_ids}`, never the query text.
- Action codes used by the console are listed in §17. `audit_log` is append-only (no `update`/`delete` grant, a trigger that raises).

### 5.7 Bootstrap and break-glass
- The first admin: the person signs in once (so a `profiles` row exists, and they see "No access"), then STI runs `infra/scripts/bootstrap-admin.sh --tid <tenant-id> --oid <object-id>` as the database owner (amended Wed 7 Oct 2026, ADD-AUTH: never by e-mail, which is mutable and never used for authorization, 08 §5.2 and §6.1). STI reads the person's Object ID in the Entra admin center (Users → the person → Object ID); in the Keycloak demo it is the persona's `oid` attribute. The script finds the one `private.identity_links` row with that `tid` and `oid`, and refuses if there is none (the person has not signed in yet) or if the account is not active. The script inserts the `user_roles` row and an `audit_log` row (`role.bootstrap`, actor `null`, reason "deployment bootstrap"). Documented in the deployment guide. Before STI runs the script, the person has signed USJ's staff confidentiality commitment (08 §13.1; added Wed 7 Oct 2026, ADD-SEC-DP).
- Break-glass (all admins locked out): the same script. There is no hidden super-user account.

---

## 6. Web security

### 6.1 Separate origin
- The console is served from its **own hostname**, section 01 §7.1's `console` label (`console.cousj-staging.duckdns.org` in staging; proposed `console.cousj.usj.edu.lb` in production, STI decides), never a path of the API or of a public page. On the PC demo host (01 §5.6.3 option c), which has a single Tailscale Funnel name, the console keeps its own origin through its own port (`:10000`). The API is `api.<domain>`. The console has no cookies, so no cookie-scoping issue arises; bearer tokens make CSRF not applicable (research 07 A-28) [I].
- The console is not framed (`frame-ancestors 'none'`) and not indexed (`robots.txt` + `X-Robots-Tag`).

### 6.2 Response headers (Caddy)
```caddyfile
{$CONSOLE_HOST} {
root * /srv/console
encode zstd gzip
header {
Strict-Transport-Security "max-age=31536000; includeSubDomains"
X-Content-Type-Options "nosniff"
Referrer-Policy "no-referrer"
Permissions-Policy "geolocation=(), camera=(), microphone=(), payment=(), usb=()"
Cross-Origin-Opener-Policy "same-origin"
Cross-Origin-Resource-Policy "same-origin"
X-Robots-Tag "noindex, nofollow"
Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self' 'nonce-{http.request.uuid}'; img-src 'self' data: {$API_ORIGIN} {$TILES_ORIGIN}; font-src 'self'; connect-src {$API_ORIGIN} {$TILES_ORIGIN}; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; {$CSP_UPGRADE:upgrade-insecure-requests}"
-Server
}
@html path /index.html
header @html Cache-Control "no-store"
header /assets/* Cache-Control "public, max-age=31536000, immutable"
try_files {path} /index.html
templates @html
file_server
import pii_free_log        # section 01 §7.2 filtered access-log block as a Caddy snippet (snippet name proposed)
}
```
- This block lives in section 01's template `infra/caddy/Caddyfile.tmpl`; the headers on every site (01 §7.2) are a subset of these.
- *Amended Thu 17 Dec 2026 (B18b part 3a, as built):* the site body lives in `infra/caddy/sites/console.caddy`, with the API origin as its argument (`{args[0]}` in place of `{$API_ORIGIN}`); staging's `Caddyfile.tmpl` (B16a) keeps only `import access_log` and `import sites/console.caddy https://api.{$PUBLIC_BASE_DOMAIN}`, and the local prod-like `infra/caddy/console-local.Caddyfile` imports it with `{$API_ORIGIN}`. `{$ERRORS_ORIGIN}` is gone (no error tracking). `CSP_UPGRADE` is never passed to the edge container, so the default applies there. `header @html Cache-Control "no-store"` above never matched `/` or a deep link, since `header` runs before `try_files` rewrites the path: the file matches the response instead (`Content-Type text/html*`). `tools/checks/console-site.test.ts` and `caddyfile.test.ts` pin the rules.
- **No `wss://` (amended Wed 7 Oct 2026, ADD-SEC-RECON; the earlier text wrongly said that 01 lists it):** 01 §7.2 and this block both leave `wss://api.<domain>` out of `connect-src`, and 08 §16.3, which had it, now copies this block; this section owns the console CSP; the console uses no Realtime (AC-4), so it is left out (RQ-6). `'self'` is not needed in `connect-src` either (the console fetches nothing from its own origin).
- In CI and the local prod-like run (plain `http://localhost:8088` against an `http://127.0.0.1:54321` API), `CSP_UPGRADE` is set to an empty string, because `upgrade-insecure-requests` would rewrite the API calls to `https`. Browsers ignore HSTS on plain HTTP, so that header can stay. Staging and production leave `CSP_UPGRADE` unset (the default applies).
- *As built, Wed 23 Dec 2026 (S0-138, B44):* the site body takes two arguments, the API origin and our own tiles origin `https://tiles.<domain>` (the block's `{$TILES_ORIGIN}`), which `img-src` and `connect-src` list for the campus map preview; the map's worker is a file of the console's origin, covered by `script-src 'self'`.
- `connect-src` lists only the API origin and the tiles origin: no third party (*amended Fri 18 Dec 2026: the error-tracking origin, `ERRORS_ORIGIN`, is gone with the error-tracking server, ADR 0017*). The IdP redirect is a navigation and needs no CSP entry.
- `img-src data:` is needed for the TOTP QR code (SVG returned by Supabase, shown as a data URL [V]); the API origin is needed for Storage signed URLs (X1 photos).
- **Style nonce (AC-6):**
  1. `vite.config.ts` sets `html: { cspNonce: 'CSP_NONCE' }`; Vite then puts `nonce="CSP_NONCE"` on its tags and emits a `<meta property="csp-nonce" nonce="CSP_NONCE">` tag [V; exact attribute to confirm in CON-1, I].
  2. `scripts/inject-nonce.mjs` replaces `CSP_NONCE` in `dist/index.html` with `{{placeholder "http.request.uuid"}}`.
  3. Caddy's `templates` handler renders that placeholder [V] with the per-request UUID `{http.request.uuid}` [V], the same value used in the CSP header of that response [I, proven by the header test in CON-1].
  4. `main.tsx`, before rendering: `import { setNonce } from 'get-nonce'; const n = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.nonce; if (n) setNonce(n);` so react-remove-scroll's `<style>` carries the nonce [V, secondary].
  5. A UUIDv4 carries 122 random bits, slightly under the 128 bits usually recommended for a nonce [I]; acceptable for style-only use. Scripts need no nonce (`script-src 'self'`, no inline script).
- **Dev server:** Vite's dev server needs inline styles for HMR, so the CSP is not applied to `vite dev`. Every CSP test runs against the built app behind Caddy (§7.2).
- **Not in v1:** Trusted Types (`require-trusted-types-for 'script'`), CSP reporting endpoint.

### 6.3 XSS and injection
- All member-supplied text (names, report details, messages in evidence, request notes, contest notes) renders as React text nodes. JSON evidence renders as `<pre>{JSON.stringify(value, null, 2)}</pre>`.
- URLs from data (fuel `source_url`, emergency `source_url`) render as links only if `new URL(v).protocol === 'https:'`; otherwise as plain text with a warning icon.
- No user text in `title` attributes built by string concatenation with HTML; tooltips use Radix Tooltip with text children.
- Server side: RPC parameters are typed; no dynamic SQL in `admin_*` functions (03 rule: no `EXECUTE format` without `%I`/`%L`).

### 6.4 Personal data in the browser
- Search terms, filters and user ids for search stay in component state, never in the URL query (R-5). Detail routes carry a UUID only (`/users/:id`), which is not personal data on its own.
- The TanStack Query cache is cleared on sign-out, idle timeout and role loss.
- `Cache-Control: no-store` on `index.html`; API responses are already `no-store` for authenticated calls [I, confirm in CON-1].
- No analytics. No error event leaves the browser (*amended Fri 18 Dec 2026, ADR 0017: no error-tracking server*), so no report text or name can travel in an error payload.

### 6.5 Rate limits on staff reads
| RPC | Limit | Error |
|---|---|---|
| `admin_search_users` | 30 calls / 10 min / staff member | `rate_limited` |
| `admin_get_report_conversation` | 20 / hour | `rate_limited` |
| `admin_ledger_user` | 60 / hour | `rate_limited` |

Counters use the same mechanism as the app's limits (03 `limits.*`).

---

## 7. Hosting per environment and CI/CD

### 7.1 Environments
| Env | Console origin | API origin | IdP | Served by | Data |
|---|---|---|---|---|---|
| **local (dev)** | `http://localhost:5173` (`vite dev`, no CSP) | `http://127.0.0.1:54321` (`supabase start`) | Keycloak `usj-dev` at `http://localhost:8080` | Vite | deterministic seed |
| **local (prod-like) and CI** | `http://localhost:8088` | local stack | Keycloak container | Caddy container with the built `dist/` and the §6.2 site block, `CSP_UPGRADE=""` (§6.2) | seed |
| **staging / demo** | `https://console.cousj-staging.duckdns.org` on the free host (options a/b), or `https://<pc>.<tailnet>.ts.net:10000` on the student's PC (option c) (section 01 §7.1) | section 01's staging API origin (`https://api.cousj-staging.duckdns.org`, or `https://<pc>.<tailnet>.ts.net`; staging is self-hosted, 01 AR-1) | Keycloak at `idp.cousj-staging…` (or port 8443 on the PC), and our own Entra test directory (switched through `auth.provider`, 01 §8) | Caddy on the free staging host (01 AR-2), which already serves the console in section 01's plan (no new service) | fictitious only |
| **production (after the result, STI)** | proposed `https://console.cousj.usj.edu.lb` (STI decides, 01 OQ-4) | proposed `https://api.cousj.usj.edu.lb` | USJ Entra | Caddy of the Docker Compose `edge` profile on USJ infrastructure (or STI's reverse proxy with the same headers) | real |

- The staging hostname is section 01's choice: **no bought domain** (student answer, 28 Sep 2026): a free DuckDNS name on options (a)/(b), the Tailscale Funnel name on the PC, with `sslip.io` names as the $0 fallback (01 §7.1, OQ-3 answered). `cousj-staging` is an example DuckDNS name, fixed at B16.
- Optional production hardening, STI's choice: restrict the console site block to USJ networks or VPN with Caddy `remote_ip` matchers. Off by default (see Open questions).

### 7.2 Build and deploy
- **Configuration (AC-5):** `apps/console/.env.example` lists only public build-time values (section 01 class C1): `VITE_API_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_ENV` (`local` · `staging` · `production`), `VITE_IDP_END_SESSION_URLS` (no error-tracking DSN: the project runs none, decided Tue 15 Dec 2026). 01's `env:check` refuses any `VITE_` name containing `SECRET`, `PRIVATE`, `SERVICE_ROLE`, `PASSWORD` or `KEY` (except `PUBLISHABLE_KEY`). `src/config.ts` validates them with zod at start-up. *As built (B18c):* on a host the same four values come from `/config.js`, a script of the console's own origin that `deploy.sh` writes from the host file's public names (so one build serves any host, and the CSP of §6.2 is unchanged); the host's value wins, each one on its own, and the same zod schema checks it.
- **Runtime public config:** at start-up, before sign-in, the console calls `get_public_config()` (section 01 class C4) for `auth.provider`, `app.environment_label` and `wallet.provider`, as the app does.
- **Build:** `pnpm --filter console build` runs `vite build`, then `node scripts/inject-nonce.mjs`, then two assertions: (a) `dist/index.html` has no inline `<script>` without `src`; (b) no forbidden string (R-1) in `dist/**`. The build values are optional: a build with none serves any host, since `/config.js` carries them.
- **Deploy:** section 01 §5.4.5's `deploy-staging` workflow builds the console on the runner and `deploy.sh` copies it to Caddy's root; nothing console-specific is added except a check that `VITE_API_URL`'s origin equals the `API_ORIGIN` used in the console site block. Production (STI) uses the same script from source.

### 7.3 CI jobs for the console (added to the regression suite)
| Job | Content | Gate |
|---|---|---|
| `console-lint-type` | ESLint, `tsc --noEmit`, Prettier, i18n keys complete, Semgrep console rules | 0 errors |
| `console-unit` | Vitest | green |
| `console-build` | build script (§7.2) | green |
| `console-headers` | start Caddy with `dist/`; `curl -I` checks every header of §6.2; two requests give two different nonces; the nonce in the header equals the `<meta>` nonce in the body | all pass |
| `console-e2e` | Playwright against Caddy + local Supabase + Keycloak; Chromium, Firefox and WebKit; 1280×800 and 768×1024 | green, 0 CSP violations, axe 0 serious/critical |
| `db` (existing) | pgTAP incl. the `admin_*` role matrix (§13.1) | green |
| `zap` (weekly from B50, and before every gate and release tag; 09 §5.4 `weekly.yml`; amended Wed 7 Oct 2026, ADD-SEC-RECON: was `zap-baseline`, nightly) | ZAP baseline against staging console | 0 High/Medium |

---

## 8. Shell, navigation and shared components

### 8.1 Shell
- **Sidebar** (collapses into a menu button under 1024 px): items filtered by role and by the flags in `whoami().flags`. Each queue item shows a count badge from `admin_overview()`.
- **Top bar:** environment badge (LOCAL grey, STAGING amber, nothing in production), « MODE TEST — fictitious money » banner when `wallet_provider = 'mock'` (R-14), a red "Wallet invariants failing" banner when X6 invariants are red (links to `/wallet`), the staff member's name and roles, "Sign out".
- **Content:** page title, optional filters row, main area. Layout works from 768 px width; below that, tables scroll horizontally inside their container (the page itself never scrolls sideways).

*As built Sun 27 Dec 2026 (look B):* from 1024 px up there is no top bar: the product name, the sections (each with an icon) and, at the foot, the staff member and Sign out are one navy sidebar. Under 1024 px they are a navy top bar with Menu. The sidebar's foot shows the staff member's initials, name, role and environment (nothing for it in production) and Sign out as an icon button, so there is no badge by the product name.

### 8.2 Shared components (built once in CON-1/CON-3, reused by every page)
| Component | Behaviour |
|---|---|
| `DataTable` | Keyset pagination (`cursor`, `limit` 25 or 50), loading skeleton, empty state, error state with "Retry"; no client-side sort of server pages |
| `DetailSheet` | Right-hand sheet for row details; closes with Esc; focus returns to the row |
| `ReasonDialog` | Title, consequence summary (from a preview RPC when one exists), reason textarea with counter (10–500), optional message-to-member textarea (≤ 300), quick-pick templates, optional **typed confirmation** (the user types a given word, used for bans, the kill switch and role grants), Confirm/Cancel; generates `client_request_id` on open |
| `VersionedSettingsForm` | Renders keys from `admin_list_settings` (§11): current value, default, unit, bounds, phase badge, "applies to" note; shows a diff dialog (old → new) before the `ReasonDialog`; sends `expected_version` per key |
| `SettingsHistoryDrawer` | *As built Fri 19 Dec 2026, B45 part 2c:* a `DetailSheet` over `admin_settings_history` for one key (admin only), read only while a key is chosen: the saved versions newest first as a table (version, Beirut time, old → new, reason); never who saved; a value the audit log withheld reads "Not kept in the log"; an empty list says the key has not changed since it was first set |
| `UserChip` | `display_name` only: no member role and no faculty (AC-20, S0-19, S0-20); "Deleted member" for pseudonymised accounts; links to `/users/:id` if the viewer may open it |
| `CampusFilter` | A select of the campuses (`short_name`, in `sort` order; inactive ones marked "closed"), default "All campuses" (null); kept in component state only, never in the URL (R-5); used on the Overview, Stats and Calendar |
| `StatusBadge` | One colour per state, text always present (not colour-only) |
| `MoneyText` | Minor units → `$1.65`; appends " (test)" when the provider is the MockWallet |
| `DateTime` | Asia/Beirut, format `Mon 12 Oct 2026, 07:30`, relative age in queues ("3 h ago"), "Beirut" label in tooltips |
| `AuditTrail` | Last 20 audit rows for one entity (`admin_entity_audit`) |
| `Toaster` | `@radix-ui/react-toast`, `role="status"`, 6 s, never used for errors that need action |
| `ErrorMessage` | Maps the RPC `message` code to `errors.<code>`; unknown codes show "Something went wrong (reference <request id>)"; a response that is not JSON, or is `text/html` (a WAF block page, 01 §7.4), shows `edge_blocked`: "Blocked by USJ network security. Support ID: <id>", with no retry loop, and the GlitchTip event carries the status, host and support ID, never the body (added Wed 7 Oct 2026, ADD-SEC) |

### 8.3 Accessibility and compatibility
- WCAG 2.2 AA as the target (the app's standard, APP-CONCEPT §2): keyboard-only operation of every action dialog, visible focus, labels on every input, colour contrast from the tokens checked in CI (axe), `lang="en"`.
- Browsers: the current and previous major versions of Chrome, Edge, Firefox and Safari on desktop [I]. Tested with Playwright's Chromium, Firefox and WebKit.

### 8.4 Polling
- Queue pages and the Overview refetch every 60 s while the tab is visible (`refetchInterval: 60_000`, `refetchIntervalInBackground: false`), and on window focus.
- Detail pages do not poll; they refetch after each mutation and show "This item changed since you opened it" when a mutation returns `invalid_state`.

---

## 9. Pages

### 9.1 Sign-in, callback, MFA, no access (P1, Core)
Specified in §4. **Acceptance:**
- [ ] A member persona signs in and lands on `/no-access`; an `audit_log` row `console.access_denied` exists; no console RPC other than `admin_whoami` succeeds with that token.
- [ ] The moderator persona signs in, enrols TOTP on first sign-in, lands on `/`; `console.session_start` is audited.
- [ ] With the moderator's `aal1` token, any `admin_*` RPC except `admin_whoami` returns `mfa_required`.
- [ ] After sign-in, `localStorage.length === 0`, no cookie exists for the console origin, `sessionStorage` has no key after the callback.
- [ ] A reload returns to `/login`; idle 15 min (simulated clock) signs out.

### 9.2 Overview (Core; tiles added by X1, X2, X3 and X6)
- **Amended (S0-135, Fri 16 Oct 2026)** the tiles below render as a **"Needs you" list**: one row per non-zero queue item, sorted overdue first (red text and a red icon disc), then reports, contests and the X items; each row says what, how many and how old, and links with its filter; then **"Campuses this week"** as a table (campus, trips in the next 7 days, booked seats, open pins; a campus with 0 stays listed). The shell (§8.1) is the sidebar as written: the navy car tile and "CoUSJ Console", icon rows with red counts, the active row in the tint, the staff member and Sign out at the bottom.
**Purpose:** what needs attention now. **Data:** `admin_overview(p_campus_id)` → counts only. **Campus filter** (`CampusFilter`, AC-19): null (the default) counts every campus; a campus id counts only items tied to a trip, series or pin of that campus. Items with no campus (a report filed from a profile, a fuel price, the wallet) are counted only under "All campuses".
| Tile | Content | Tag | Visible to |
|---|---|---|---|
| Campuses | active campuses (n of the rows); per active campus: trip occurrences in the next 7 days, booked seats, open passenger pins; a campus with no trip in 7 days is listed with 0, never hidden | Core | moderator, admin |
| Reports | open unassigned · assigned to me · escalated · oldest open age · overdue (older than the first-action target, `moderation.first_action_target_h`, default 48 h) | Core | moderator, admin |
| Contests | open · overdue (older than `moderation.contest_target_h`, default 120 h = 5 working days as an approximation) | Core | moderator, admin |
| Fuel price | pending rows · last approved 95-octane date (amber after 14 days) | X3 | admin |
| Vehicle review | pending | X1 | moderator, admin |
| Traffic provider | calls this month vs `traffic.monthly_cap` (from `private.traffic_api_usage`, 02/04); amber from 80 %, when the adapter falls back to the free model | X2 | admin |
| Wallet | kill switch state · disputes with money · blocked releases · invariants green/red with last run time | X6 | admin |

Each tile links to its page with the matching filter. **Acceptance:** counts equal the seed's known values, for "All campuses" and for each seeded campus; the per-campus counts add up to the all-campus count for trip-based tiles; a moderator never sees the X3 fuel or X6 tiles.

### 9.3 Reports and moderation (Core)

**Purpose:** review member reports and decide warn / suspend / ban or dismiss (APP-CONCEPT §2 "Moderation").

**Report states** (section 02 enum `report_status` = `open`, `in_review`, `actioned`, `dismissed`; escalation is a flag, `reports.escalated_at`, not a state):
```
open ──take──▶ in_review ──sanction / remove content / security cancel──▶ actioned
  ▲               │  │ ──dismiss (reason)──▶ dismissed
  └──release──────┘  └──escalate (reason): sets escalated_at, stays in_review; from then only an admin decides
actioned | dismissed ──reopen (admin, reason)──▶ in_review
```
*(As built, B40 part 2, Thu 17 Dec 2026: a report that was escalated before it closed reopens as `escalated`, via `in_review`, so only an admin decides it again.)*
*As built (B40 part 1, Thu 17 Dec 2026):* 02's enum as built (B39) is `open`, `in_review`, `escalated`, `actioned`, `dismissed`, so escalation is the state `escalated` and there is no `escalated_at`; `admin_list_reports` takes it as its `escalated` filter (`yes`, `no`, `any`) and lists it first. `admin_get_report` returns the evidence snapshot as filed and no live message.
*(As built Thu 24 Dec 2026, B39: a report the system filed itself has no reporter and is marked in its evidence. Both reads say `automatic`, and the queue and the detail show "Automatic" as its reporter, not "Deleted member". With no reporter (automatic, or a deleted account), no `report.closed` is sent, and the Dismiss dialog does not promise one.)*

**Queue (`/reports`):**
- Filters: status (default `open` + `in_review`), escalated (yes / no / any), category (02 enum `report_category`: `harassment`, `inappropriate_message`, `unsafe_driving`, `asked_for_cash_or_fare`, `fake_identity`, `discrimination`, `spam`, `low_rating_followup` X4, `payment` X6, `charter`, `other`), source (where it was filed: profile, chat, trip, rating X4, Urgence screen X5; the data-model section names the column), assigned (me / unassigned / anyone).
- Columns: age, category, source, target (`UserChip`), reporter (`UserChip`), open reports on the same target (count), assignee, status, "Escalated" badge, "money held" badge (X6).
- Sort: escalated first, then oldest first. Overdue rows (see §9.2) show an "Overdue" badge.
- `payment` reports (X6) also appear on `/wallet/disputes` when they concern a held amount.
- Row click → `/reports/:id`.

**Detail (`/reports/:id`):** `admin_get_report(id)` (audit `report.view`).
- **Amended (S0-136, Fri 16 Oct 2026)** the detail page has two columns: the blocks Header, Report, Evidence snapshot (messages drawn as chat bubbles), Related and Audit trail on the left; on the right a sticky **Decide** panel holding the Actions as a plain radio list (no helper lines; S0-136b: "all these small grey text remove them"; Target history moves to the left column under Related), the reason field (10–500), the optional message to the member, and one confirm button named after the choice; the `ReasonDialog` opens only for the typed confirmation (ban). C04 contest detail uses the same layout.
- *As built Mon 28 Dec 2026 (look B):* the title line is the back arrow, the category, "· about" with the member's name, the status badge, and Take or Release at the end; the Report block has no separate status row. Member search hits are rows on one card with the member's initials.
| Block | Content |
|---|---|
| Header | category, source, status, age, assignee, "Take" / "Release" buttons |
| Report | the reporter's text (≤ 1,000 chars, plain text), filed at |
| Evidence snapshot | from `reports.evidence` (schema below): target profile fields, trip summary (direction, departure time, status, stop **labels** only), up to 50 messages captured at filing time, the request note, the photo (X1, through `get-media-url`: a 10-minute signed URL, 01 §11; amended Wed 7 Oct 2026, ADD-SEC-RECON: was 300 s), the rating (X4) |
| Target history | account status; prior sanctions (type, date, lifted?); reports received (count, last 12 months); reliability counts (X4 shows them; the counts exist from Core); system cancellations the target caused by blocking (count, 03 DL-9) |
| Related | other open reports on the same target (links); contests on the same trip |
| Actions | "View full conversation" (only if a conversation is attached), "Remove message" (on a message of the evidence or the conversation), "Dismiss", "Escalate to admin", "Warn", "Suspend 7 days", "Suspend 30 days", "Ban" (admin), "Remove photo" (X1), "Cancel trip for safety" |
| Audit trail | `AuditTrail` for this report |

**Evidence snapshot schema v1** (written by the report-creation RPC, which the mobile/domain sections own; the console only reads it):
```json
{ "schema": 1, "captured_at": "2026-11-03T06:12:00Z",
  "target": { "user_id": "…", "display_name": "…", "faculty": null },
  "trip": { "trip_id": "…", "direction": "to_campus", "departure_at": "…", "status": "completed", "notes": null,
            "stops": [ { "seq": 1, "label": "Driver departure" }, { "seq": 2, "label": "Pickup 1" }, { "seq": 3, "label": "CST Mar Roukoz" } ] },
  "messages": [ { "id": "…", "sender": "target | reporter | other", "sent_at": "…", "body": "…" } ],
  "request_note": null, "photo_path": null, "rating": null }
```
*(Amended Tue 15 Dec 2026, B39 part 2: the trip block also carries the trip's `notes`, so an offensive trip note a prospect reported stays on record; the target's `faculty` is null when the reporter never saw the person card, for example a prospect reporting a trip.)* Stop labels are role labels, never addresses or coordinates (R-8); the campus stop carries the trip's campus `short_name` (CST here is an example; any campus appears the same way). The target block holds what the person card showed: no member role (S0-19, so no `badge` key; campus update of 2 Oct, RQ-13), and `faculty` only if the member added it to their profile, else null (S0-20). The earned "Verified" mark is **not** captured (S0-38: a milestone that never changes once earned, stored once on the profile, not on the report); staff read it, with the date it was earned, on the member detail (§9.5).

**Actions and rules:**
| Action | RPC | Who | Rules and effects (domain section implements) |
|---|---|---|---|
| Take / release | `admin_assign_report(id, assignee)` | moderator (assign to another: admin) | `open → in_review`; release `in_review → open`. No reason needed (workflow step); audited *(as built Thu 17 Dec 2026: a moderator does not take a report whose target holds a staff role, §5.3; as built Fri 18 Dec 2026: an escalated report is assigned only to an admin, and assigning a report to the member who holds it changes nothing and writes no audit row)* |
| View full conversation | `admin_get_report_conversation(id, reason)` | moderator | Only if `reports.conversation_id` is set (else `conversation_not_attached`); returns up to 500 messages of that conversation; reason mandatory; audit `report.conversation_view`; rate limit §6.5 |
| Remove message | `admin_remove_message(report_id, message_id, reason, client_request_id)` | moderator | The message must belong to the report's conversation (`not_found` otherwise); both members then see "Message removed by moderation" in its place; the evidence snapshot keeps the original; a `moderation_actions` row `remove_content` (`content_kind = 'message'`, 02) |
| *As built Wed 23 Dec 2026 (B40)* | the two calls above | | The conversation read returns the newest 500 messages, removed ones marked and with their text, to staff who are no party. Removal needs the report `in_review`, or `escalated` for an admin; an admin where the report or the message is a staff member's; the report stays as it is. In the console both buttons sit on the attached conversation; "Remove message" on the frozen evidence's messages is not built |
| *As built Thu 24 Dec 2026 (B40)* | the two calls above | | A message report filed without the reporter's yes has no attached conversation (`has_conversation` false, the read answers `conversation_not_attached`); only the reported message can be removed from it (`not_found` otherwise). A yes given in a thread with no other message reads as a no |
| *As built Thu 24 Dec 2026 (B40), evidence* | `admin_remove_message` | | "Remove message" is on each message of the evidence too, under the same rules, so a reported message whose conversation was not shared can be removed. The snapshot keeps the text and no removed mark: the console marks only a removal made on the open page, and a second removal is refused as `invalid_state` |
| *As built Sun 27 Dec 2026 (B92), group reports* | `admin_remove_message` | | A trip group is never a report's attached conversation: for a group report, removal acts only on the snapshot's lines (`not_found` otherwise) |
| *As built Wed 23 Dec 2026 (B40)* | `admin_security_cancel(trip_id, scope, ...)` | | `series_future` cancels every occurrence of the series not yet started and ends the series; a named report must be taken and about the driver or the trip, and stays open; riders, pending requesters and the driver get `trip.security_cancelled`; an admin for a staff driver's trip. Refused as `involved_party`: a rider or pending requester of the trip, and anyone, admins too, who reported the driver or the trip or rode with the driver lately (the sanction rule's windows) |
| Dismiss | `admin_dismiss_report(id, reason)` | moderator (escalated, or about a staff member: admin) | → `dismissed` (report status and an `audit_log` row `report.dismiss`; no `moderation_actions` row, 02 enum); the reporter gets "Your report was reviewed. Thank you." |
| Escalate | `admin_escalate_report(id, reason)` | moderator | Sets `escalated_at`; the report stays `in_review`; every admin gets `staff.report_escalated` *(as built Thu 17 Dec 2026, B40 part 2: 02's `report_status` has the state `escalated`, which the queue already filters on, so the report moves `in_review` → `escalated` and no `escalated_at` column exists; the admins who are no party are told, not the actor; dismissing an escalated report is an admin's, and the reporter gets `report.closed` (03 §3.17), not 06's `report.reviewed` template)* |
| Reopen | `admin_reopen_report(id, reason)` | admin | `actioned` or `dismissed` → `in_review` *(as built Thu 17 Dec 2026, B40 part 2: a report that was escalated before it closed reopens as `escalated`, so a moderator cannot decide it again; the closing is cleared and the assignee kept; as built Fri 18 Dec 2026: a reopening that returns it to `escalated` sends `staff.report_escalated` to the admins again, as an escalation does)* |
| Warn / suspend / ban | `admin_apply_sanction(user_id, action, reason, user_message, report_ids, client_request_id, reason_code)` after `admin_preview_sanction(user_id, action)` | warn, suspend: moderator; ban: admin; target is staff: admin | See the sanction table below. All listed reports (they must target this user) → `actioned`. The reporter of each gets "Your report was reviewed. Thank you." (never the outcome) |
| Lift | `admin_lift_sanction(moderation_action_id, reason, client_request_id)` | suspension: moderator; ban: admin | Writes a **new** `moderation_actions` row `lift` (`lifts_action_id` = the original, 02) (the table is append-only, 02 DM-11); the account returns to `active`; cancelled trips are not restored; the member is notified |
| Lift (departed member) | `admin_lift_departed_ban(report_id, reason)` | admin | Takes back a ban decided on a deleted member's report (03 §3): the code is deleted, or an ordinary ban that was under it comes back; audited; no notice, the account is gone *(as built Sat 26 Dec 2026, B40: the report page's "Deleted member" panel, shown from the report's `departed` flags: warn or suspend while a code waits (moderator; escalated: admin), ban behind the typed word (admin), and this lift (admin))* |
| Remove photo (X1) | `admin_remove_content(kind, target_id, reason, user_message, report_ids, client_request_id)` | moderator | `kind` = `profile_photo` (v1 has no car photo, 01 §11); the Storage object is deleted and the path cleared; a `moderation_actions` row `remove_content` (`content_kind = 'profile_photo'`, 02); the member is notified |
| *As built Sun 27 Dec 2026 (B59), server* | `admin_remove_content` | | `kind` = `profile_photo` only (a message is `admin_remove_message`'s). Listed reports must be about the member and `in_review` (or `escalated`, admin) and stay as they are. Refused: the actor's own photo, an involved party, a staff member's photo to a moderator, a member with no photo (`invalid_state`). Audited as `moderation.remove_content` (not `content.remove`), so the audit log withholds the actor and reason like any other decision. The member and report audit trails (`admin_entity_audit`) do not list removals yet; the member's history does |
| *As built Sun 27 Dec 2026 (B59), evidence* | `create_report` | | `evidence.photo_path` names the reported member's photo at filing. The object is not deleted while a report names it, after a removal or an account deletion included; it goes with the report (retention). |
| *As built Sun 27 Dec 2026 (B59), view* | `get-media-url` `{kind: 'report_photo', report_id}` | | A 10-minute link to the photo the report kept, through `admin_get_report_photo`: moderator or admin with MFA, never a party to the report, only while the report is `open`, `in_review` or `escalated` (X1-9), audited `report.view`. No call limit of its own, as the other staff reads. |
| *As built Mon 28 Dec 2026 (B59), page* | | | With `features.photos` on, a report that kept a photo offers "Show photo" (fetched on the click, held in memory alone) while the report is open, and "Remove photo" while it is `in_review` (or `escalated`, admin). The removal takes the member's current photo, which may not be the kept one; the dialog says so. `get-media-url` answers the browser's preflight itself (any origin, no credentials), as the gateway leaves CORS to each function. |
| Cancel trip for safety | `admin_security_cancel(trip_id, scope, reason, user_message, report_ids, client_request_id)` | moderator | `scope` ∈ `occurrence`, `series_future` (03 `cancel_trip`'s values); only future occurrences; passengers notified "This trip was cancelled by CoUSJ moderation"; bookings get `cancel_reason = 'moderation'`; no reliability mark; full return of held money (X6); a `moderation_actions` row `security_cancel` (RQ-8) |

**Sanctions** (APP-CONCEPT: warn → suspend 7 or 30 days → ban, always a human decision with a reason and an audit record; 03 DL-10). `p_action` ∈ `warn`, `suspend_7d`, `suspend_30d`, `ban`:

*As built Wed 23 Dec 2026 (B40, S0-82):* the reason dialog of a suspension or a ban also asks for the category the member is shown (02 §6.7.3's list, `p_reason_code`). None is picked beforehand, none is taken from the report, and Confirm waits for it; a warning has none.
| `p_action` | `moderation_actions` row (02 enum `moderation_action_kind`) | Account (`profile_private`, 02 §5.1) | Effects |
|---|---|---|---|
| `warn` | `warn` | unchanged | Notification "You received a warning from CoUSJ moderation" + category + optional message. No restriction |
| `suspend_7d` / `suspend_30d` | `suspend`, with `ends_at = now() + 7 d / 30 d` | `account_status = 'suspended'`, `suspended_until = ends_at` | While active, the member is not in good standing (02 DM-8; 03 §1.2): export, deletion, withdrawal and finishing an in-progress trip still work. Same transaction: future trip occurrences where the member drives and bookings where they ride that **depart before `ends_at`** are cancelled as system cancellations with `cancel_reason = 'moderation'` (AC-8); their pending requests and invites are withdrawn; series stay but materialise nothing before `ends_at`. Notification with the end date |
| `ban` | `ban` | `account_status = 'banned'` | As a suspension with no end: every future occurrence and booking cancelled (`moderation`), series and standing bookings ended, staff roles revoked (audited as `role.revoke`, with the ban's own reason; *as built Fri 18 Dec 2026, B40 part 3*). The identity stays refused at sign-in even after account deletion (02 `banned_subjects.subject_hash`, an HMAC of `tid:oid`, section 08 §13.3) |

- **Overlaps:** the account shows the most severe active sanction (ban > the suspension with the latest end). A new suspension while suspended moves `suspended_until` to the later end; a warn during a suspension is allowed.
- **Verified mark (S0-35, clarified by S0-38, Fri 2 Oct 2026):** no sanction touches the earned "Verified" mark. It is a milestone kept for good (03 DL-19 owns the rule; 02 §5.5 stores it once, at the member's first completed trip, and never clears it), so a `warn`, `suspend`, `ban` or `lift` writes nothing to it and changes nothing about it; while a suspension or a ban lasts, the member is in no search and has no upcoming trip anyway (08 §6.7). The sanction's notification is unchanged. (As S0-35 was first written, a sanction removed the mark until the next clean completed trip; OQ-C11 is withdrawn.)
- **Ladder hint:** the dialog shows the member's history and a hint ("No prior sanction: a warning is the usual first step"). It never blocks a choice; skipping a step is allowed with the reason.
- **Preview:** `admin_preview_sanction` returns `{ trips_cancelled, bookings_cancelled, passengers_affected, series_affected, held_amount_returned_minor (X6) }` for the dialog's consequence summary; no writes.

**Errors:** `invalid_state` (report already closed by someone else), `involved_party`, `self_action_forbidden`, `forbidden`, `reason_required`, `conversation_not_attached`, `rate_limited`.

**Acceptance:**
- [ ] The seeded report "asked me for cash" (PLAN S10) → take → view evidence → warn with a reason → the report is `actioned`, the target has a `warn` row, the reporter's inbox shows "reviewed", an `audit_log` row `moderation.warn` exists.
- [ ] Suspend 7 days on a driver with 2 upcoming occurrences inside the week and 1 after: the 2 are cancelled, their passengers notified, the third remains; no `reliability_events` row is created; the driver cannot publish (`account_inactive`) but can open the privacy centre; the cancelled bookings carry `cancel_reason = 'moderation'`.
- [ ] A moderator calling `admin_apply_sanction(..., 'ban', ...)` gets `forbidden`; the admin succeeds; the banned persona's next sign-in to the app is refused.
- [ ] A moderator who is the reporter of a report gets `involved_party` on every action of that report.
- [ ] Payloads `<img src=x onerror=alert(1)>` and `javascript:alert(1)` in names, report text and messages render as text; no dialog opens; 0 CSP violations.
- [ ] The evidence and conversation views show no coordinate: a scan of the rendered text for Lebanese coordinate pairs (`3[3-4]\.\d{3,}\s*,\s*3[5-6]\.\d{3,}`) finds nothing.

### 9.4 Contests (Core; X6; late arrival Core since Thu 8 Oct 2026, S0-58)

**Purpose:** decide contested marks and settlements (APP-CONCEPT §2: no-shows "either side can contest within 24 h"; late arrival "the driver can contest within 24 h"; the short contest window before a release). The records are `disputes` rows (section 02 table 28, enums below); **section 03 §3.12 owns their state machine, windows and money outcomes**. The console only shows them and records the decision.

**Subjects shown** (02 enum `dispute_subject`):
| `subject` | Typical case | Tag |
|---|---|---|
| `passenger_no_show` | the passenger contests the driver's « Absent » | Core |
| `driver_no_show` | the driver contests the passenger's "driver didn't come" | Core |
| `conflicting_no_show` | the system opened it: both sides claimed the other was absent (03 BK-13) | Core |
| `interrupted_trip` | the system opened it: the driver interrupted the trip (breakdown, accident, emergency; 03 TR-7) | Core |
| `late_arrival` | the driver contests a late-arrival mark (for example an accident) | Core (S0-58; was X2) |
| `payment` | the passenger contests a release during its contest window (the payment dispute) | X6 (money actions on `/wallet/disputes`, §9.16) |

Late cancellations are not contestable (APP-CONCEPT §2 gives a contest only for no-shows and late arrivals); a complaint about one is a report. The contester's reason is 02's `disputes.reason_code` (`accident_or_emergency`, `road_closure`, `police_check`, `i_was_there`, `other_side_absent`, `trip_did_not_happen`, `dropped_elsewhere`, `wrong_amount`, `late_not_measured`, `app_or_gps_error`, `other`) plus a note (≤ 500 chars, plain text). When both sides contest on the same booking (conflicting no-show claims), the two disputes appear side by side as "Related dispute on this booking"; each is decided on its own, and section 03 defines how the two outcomes combine.

**Queue (`/contests`):** filters subject, status (02 enum `dispute_status`: `open` by default; `decided`, `withdrawn`), decision (02 `dispute_decision`), money held (yes / no). Columns: age, subject, contester and other party (`UserChip`), trip date, money held (`MoneyText`, X6), overdue badge (`moderation.contest_target_h`).

**Detail:** `admin_get_dispute(id)` (audit `dispute.view`):
- **Timeline** of the booking with each event's source and server time: accepted, the promised pickup time, the driver's « I'm here » (03 DL-1), « Absent », "driver didn't come", boarding, « Arrivé » / « Bien arrivé(e) » / geofence arrival (source + evidence **buckets only**, never a coordinate, 02 DM-10), auto-close, the promised latest arrival and the measured lateness (Core since S0-58; were X2).
- The contester's reason and note; the other party's note if 03 lets them answer.
- **Pending marks** (`pending_marks`, `[{event_id, role}]`): the booking's `disputed` no-show marks in event order (two for conflicting claims, none for a trip-level contest; *as built Tue 22 Dec 2026, B38c part 2b-2:* the one disputed mark of a trip-level `late_arrival` contest, with `reliability_event.minutes_late`. Such a contest has no booking, so its decision sends `p_booking_status` as a JSON null and the Decide panel asks for no booking end). `p_marks` of the decision lists exactly these, each with its decision.
- Each party's dispute history (opened, decided for or against them; last 12 months).
- Money (X6): held amount and what each outcome would do (`would_release_minor`, `would_refund_minor`), computed by the server.

**Decision:** `admin_resolve_dispute(p_dispute_id, p_decision, p_booking_status, p_driver_amount_minor, p_marks, p_reason, p_user_message, p_client_request_id)` (03 §4.11; `p_decision` is 02's `dispute_decision`).
| `p_decision` | Used for | Meaning | Money (X6, when held) |
|---|---|---|---|
| `void` | a contested mark | the contester is right: the mark is voided (`reliability_events.status = 'voided'`) | follows the contester (03 §3.12) |
| `uphold` | a contested mark | the mark stands (`reliability_events.status = 'confirmed'`) | follows the original rule |
| `passenger_absent` · `driver_absent` · `both_void` | `conflicting_no_show` | which claim is right, or neither | 100 % to the driver · full return · full return |
| `release` · `refund` · `split` | `payment`, `interrupted_trip` | the full current share to the driver · all back to the passenger · `p_driver_amount_minor` to the driver, the rest back | as named |

- `withdrawn` is set by the contester in the app, never by the console.
- Rules: `involved_party`; money held → admin only (AC-9): the moderator sees the page read-only with "An admin decides contests with held money"; a decided dispute is final in v1 (no reopen).
- Both parties get the outcome ("Your contest was accepted" / "…was not accepted") plus the optional message; never the internal reason.

**Acceptance:**
- [ ] Seed: a passenger contests an « Absent » on a free ride → a moderator decides `void` → the no-show mark is `voided` and the passenger's no-show count is back to 0; both parties notified; `dispute.resolve` audited.
- [ ] Seed (X6): the same with a held $1.65 → the moderator sees it read-only and the RPC returns `forbidden`; the admin decides `void` → the hold is returned in full through the wallet state machine; the journal balances.
- [ ] The timeline of a late-arrival contest (Core since S0-58) shows "source: on-device geofence · distance ≤ 150 m · no coordinates stored" (PLAN S12 wording in English).

### 9.5 Users (Core)

**Search (`/users`):** `admin_search_users(mode, query)` (AC-16).
| Mode | Input rule | Match | Results |
|---|---|---|---|
| `email` | a full address, `lower()` compared | exact | 0 or 1 |
| `name` | ≥ 3 characters after trim | case- and accent-insensitive substring on `display_name` (`unaccent` + `pg_trgm`) [I] | ≤ 20, by similarity; if more match, the flag `more_results: true` and the text "More than 20 members match. Refine the name." |

- Result row: `UserChip`, account status, staff roles, member since (month and year).
- No empty-query listing, no wildcard, no export. The query is not put in the URL (R-5). Audit `user.search` with `result_ids`.

**Detail (`/users/:id`):** `admin_get_user(id)` (audit `user.view`).
- **Amended (S0-137, Fri 16 Oct 2026)** two columns as the report detail (S0-136): the blocks below as label and value rows on the left; the actions (warn, suspend, ban, lift; `report_ids = []`) in the sticky Decide panel on the right with the reason and one confirm button named after the choice; "Manage roles" for admins sits under the panel.
| Block | Fields | Tag |
|---|---|---|
| Identity | display name; faculty (only if the member added it on their own profile, else "Not given"; S0-20); **no member role and no `badge_source`** (the role is read only as counts through `admin_stats()`, 02 §6.1.1; AC-20, OQ-C7); account status (active / suspended until … / banned / deleting / deleted), member since, last sign-in (date only), e-mail (**admin only**) | Core |
| Verified (S0-35, S0-38) | **Verified** or **Not shown**, from the stored milestone (02's `profiles.verified_at`, set once by the member's first booking that reached `completed`, or first driven occurrence that reached `completed` with at least one `completed` booking, and never cleared; 03 DL-19, 02 §5.5); the DTO reads it and computes nothing. Verified: "Verified since <date>" (the date only, Asia/Beirut, with no trip link, place or co-rider, so it is not a trip history). Not shown: "No completed trip yet", the only way to be without it. No-shows of any status, late cancellations, late arrivals, reports and sanctions never remove it; they stay in the Reliability, Reports and Sanctions blocks. Staff only: members get the boolean `verified` and never the date; no member role here either (AC-20) | Core |
| Attestations | 18+ confirmed (date), charter version accepted, driving attestation yes/no (date); no document exists (APP-CONCEPT) | Core |
| Sanctions | every `moderation_actions` row: type, dates, lifted, actor, reason (staff-visible) | Core |
| Reports | received and filed: counts, links to reports | Core |
| Reliability | late cancellations, no-shows, late arrivals (12-month window, 03 `reliability.window`) | Core (counts recorded) / X4 (shown on ride cards) |
| Blocks | count of system cancellations caused by this member's blocks (03 DL-9); never who was blocked | Core |
| Vehicle | model, colour, plate, review status *(as built Sat 26 Dec 2026, B59: `admin_get_user`'s `vehicles` key, the listed cars with make, model, year, colour and the masked plate `plate_hint` (review-log X1-2), the default first; null while `features.vehicles` is off; the review status comes with X3)* | X1 |
| Ratings | average (after 3), count, tag counts *(as built Thu 24 Dec 2026, B76: `admin_get_user`'s `ratings` key, null while `features.ratings` is off; tags from revealed ratings only)* | X4 |
| Wallet | "Open in ledger explorer" button: navigates to `/wallet/ledger` with the user id in router state, never in the query string | X6, admin |
| Roles | current staff roles | Core |

- **Not shown, ever:** home or pickup locations, trip history list, chats, blocks list, push tokens, consents detail beyond the above.
- **Actions:** warn / suspend / ban / lift (same RPCs as §9.3 with `report_ids = []`; a reason is mandatory, for example a complaint received by e-mail), "Manage roles" (admin → §9.6).

**Acceptance:**
- [ ] A 2-character name query is refused client-side and server-side (`invalid_input`, `rule: min_length`).
- [ ] The 31st search in 10 minutes returns `rate_limited`.
- [ ] A moderator's `admin_get_user` DTO has no `email` key; the admin's has it.
- [ ] The DTO contains no field whose name matches `lat|lng|lon|location|geom|address`.
- [ ] A member persona with no faculty shows "Not given"; the `admin_get_user` DTO has no `badge` or `badge_source` key (for a moderator and for an admin), and `admin_search_users` rows (`UserChip`) carry neither role nor faculty.
- [ ] Verified (S0-35, S0-38), seed (02 §14.3): the demo driver Karim Haddad, the demo passenger Maya Khoury and Léa Azar show "Verified since <date>" (Léa's later confirmed no-show RE1 on T4 does not remove it); Jad Tannous and a generated driver, neither with a completed trip yet, show "Not shown · No completed trip yet".
- [ ] Verified, fixtures: a member's first `completed` booking, or first driven occurrence with at least one `completed` booking, shows "Verified since" that date; a driver whose only drive had only `no_show` bookings shows "No completed trip yet"; afterwards a `confirmed` no-show, a late cancellation, a late arrival, a report, a `warn`, a suspension, its `lift` and a ban all leave "Verified" with the same date, and a later completed trip does not change the date.
- [ ] `admin_get_user` returns `verified` and the staff-only `verified_on` for a moderator and for an admin, still with no `badge` key (the retired `verified_detail` key is gone); no member-facing RPC returns `verified_on`, `verified_at` or any other date of the mark (08 PT-BOPLA-01..05).

### 9.6 Staff and roles (Core, admin)
- **List:** `admin_list_staff()` → every member with a staff role: `UserChip`, roles, granted by, granted at, last console sign-in, MFA enrolled (yes/no).
- **Grant:** search a member (same search as §9.5) → choose `moderator` or `admin` → `ReasonDialog` with typed confirmation (`GRANT`) → `admin_grant_role(user_id, role, reason)`.
- **Before granting** (added Wed 7 Oct 2026, ADD-SEC-DP): the person has signed USJ's staff personal-data confidentiality commitment (08 §13.1); the `ReasonDialog` reason records it.
- **Revoke:** `admin_revoke_role(user_id, role, reason)`.
- **Rules:** §5.3 (`self_action_forbidden`, `last_admin`, `target_not_active`, `already_has_role`); granting `admin` notifies every other admin (`staff.admin_granted`); a new staff member must enrol MFA at the next console sign-in; roles never come from the IdP (research 03 §4.6).
- **Acceptance:** [ ] granting then revoking writes `role.grant` and `role.revoke`; [ ] the revoked moderator's next RPC returns `forbidden` without waiting for token expiry; [ ] revoking the only admin returns `last_admin`; [ ] a moderator calling `admin_grant_role` gets `forbidden`.

*As built Thu 31 Dec 2026 (B50, page):* `/search-flags` ("Unusual searching", moderator and admin, sidebar after Sanctions) shows `admin_list_search_flags` for today or one of the two days before: the threshold, each member above it with their count, and that each read is recorded. It reads once per choice, never again on focus or reconnect.

### 9.7 Campuses and places (Core; X7; the geofence used for arrival Core since Thu 8 Oct 2026, S0-58)

*As built Thu 31 Dec 2026 (look B):* the list's columns follow board C07 (campus, code, the counts, area, state). The calendar (§9.8) has a Status column, "Confirmed" or "To be confirmed", and "Add a date" is on the title's line.

**Campuses (`/campuses`):** every row of `campuses`, several active at once (S0-30, AC-19). The seed holds the 9 USJ teaching campuses and sites researched in `ui-design/docs/design/campuses.md` (CSM, CFDSS, CST, CSH, CIS, CLN, CLS, CZB, CZB-TAA), all active by default (OQ-C10). An active campus is a destination in the app's "Where to?" list and in search; a closed (inactive) one is neither, and its row stays.

**List view:** `admin_list_campuses()` returns, per row: `code`, `short_name`, `active`, trip occurrences in the next 7 days, active series, open passenger pins, active gates, and whether the geofence is an outline or a fallback circle. Moderators see the list read-only. Counts only, never a member or a pin (R-8).

| Field | Type and rule | Editable | Tag |
|---|---|---|---|
| `code` | 02 §6.2.1's CHECK `^[A-Z]{2,6}(-[A-Z]{2,4})?$`, unique (e.g. `CST`, `CFDSS`, `CZB-TAA`); the console checks the same pattern before saving, so it never accepts a code the database refuses (02 owns the rule) | on create only | Core |
| `name` | 3–120 chars (e.g. "Science and Technology Campus") | ✅ | Core |
| `short_name` | 2–40 chars ("CST Mar Roukoz"); shown on cards, buttons and the "Where to?" list | ✅ | Core |
| `aliases` | up to 5 other codes or spellings, each 2–40 chars of clean text, matched by the app's "Where to?" search (e.g. `CSS` for CFDSS; 02 §6.2.1, checked by `admin_upsert_campus`) | ✅ | Core |
| `location` | the campus **reference point**: where a trip ends or starts when no gate is chosen (OQ-C9); latitude 33.05–34.70, longitude 35.10–36.63 (Lebanon bounding box 35.10,33.05 → 36.63,34.70, 04 §2.2 [V, research 04 §0.2]), 5 decimals (02 §1.2). None of the seeded points is a gate (research file §1; 02 §6.2.1); a gate is a `places` row of kind `campus_gate` | ✅ | Core |
| `address` | ≤ 200 chars | ✅ | Core |
| `active` | boolean: open or closed | ✅ with rules below | Core |
| `geofence` | **nullable** (02 §6.2.1). Either the campus polygon (GeoJSON Polygon pasted or uploaded, ≤ 200 vertices, must contain `location`; the device adds `arrival.campus_buffer_m`, 50 m, 04 §9), or **null** = no outline known, so 04's circle of `arrival.campus_fallback_radius_m` (300 m) around the reference point applies, with no buffer added (04 N14). Seeded from the OSM outline for CST, CSM, CSH, CIS and CLS and null for CFDSS, CLN, CZB (building only) and CZB-TAA (02 §14.1). The form's "Use a circle" action ("Clear outline") saves **null**, never a circle polygon (OQ-C8 settled by 02) | ✅ | Core (seeded, and used for arrival since S0-58; was X2) |
| `sort` | integer: the order of the "Where to?" list after the member's recent campuses | ✅ | Core |

Column names are section 02's `campuses` (integration pass: `address_label` → `address`, `sort_order` → `sort`, the per-campus `arrival_radius_m` replaced by the polygon + the global buffer setting).

- **As built (Tue 22 Dec 2026, C07 part 1):** `admin_list_campuses()` returns an array of one object per campus, in `sort` then `code` order, closed ones included: `id`, `code`, `name`, `short_name`, `aliases`, `address`, `location` (GeoJSON Point), `geofence` (GeoJSON Polygon or null), `geofence_kind` (`outline` or `fallback`), `active`, `sort`, and the counts `trips_next_7d` (trips departing in the next 168 hours, except cancelled or lapsed ones, as the Overview counts them), `active_series` (status `active`), `open_pins` (open and not expired) and `active_gates`. So the edit form needs no second read. `campuses` has no `updated_at` yet, which `admin_upsert_campus`'s `expected_updated_at` needs: the write part adds it.
- **As built (Tue 22 Dec 2026, C07 part 2):** `campuses.updated_at` exists (touch trigger) and the list returns it. `admin_upsert_campus` is admin-only; `p_campus` is a partial object of the keys `id`, `code`, `name`, `short_name`, `aliases`, `address`, `location`, `geofence`, `active`, `sort` (an unknown key is `invalid_input`); a create has no `id`, a null `expected_updated_at` and needs code, name, short name, address and location; an update needs `id` and the `updated_at` read (`version_conflict` carries the stored one in `detail`), and a save that changes nothing is `invalid_input`. Closing: `last_active_campus`, then `campus_in_use` with `detail` `{count, trips, series, pins}`. A value the diff would refuse (an eight-digit postcode in an address) is logged as `"withheld"`. The audit diff cannot hold a coordinate (08 §13.4), so a move is logged as `reference_point_moved_m` and the outline as `outline` (a change of kind), which is lower-ranked than 06 §5.6's wording.
- **As built (Wed 23 Dec 2026, C07 part 4b):** `/campuses` lists what `admin_list_campuses()` returns, in its order, with the name under the short name; no editing yet.
- **As built (Wed 23 Dec 2026, C07 part 4c, form):** `/campuses/:id` holds the form and `/campuses/new` creates a campus; open and close are their own buttons and saves; the gates tab comes next.
- **As built (Thu 24 Dec 2026, C07 part 4c, gates):** a second tab on `/campuses/:id` lists the campus's gates and pickup points, adds and edits one, and closes or opens it, each with its own reason; a moderator reads only. The map preview comes next.
- Save: `admin_upsert_campus(campus jsonb, expected_updated_at, reason)`; a new campus is created closed and opened by a second save, so its point and geofence are checked first.
- Rules: any number of campuses may be active (AC-14 withdrawn); closing the last active campus → `last_active_campus`; closing a campus with future trip occurrences, active series or open passenger pins → `campus_in_use` (`detail.count`), so drivers and passengers end them first under the normal rules (this is the one campus-closing rule, also AC-19; 02 DQ-7's default "scheduled items run to their end" and B44's reference to it are asked to follow it, RQ-15); for a day or a few days, use a `closure` in the calendar with that `campus_id` instead (§9.8). Opening or closing writes `campus.update` with the reason.
- Moving a campus reference point by more than 500 m needs typed confirmation (`MOVE`), since it changes every ETA and the arrival check of that campus. The seeded points of low or medium confidence (CZB-TAA is a proxy point; CZB, CLN, CFDSS and CIS medium) are checked and edited here before launch (OQ-C10).
- "View on OpenStreetMap" link: `https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=18/{lat}/{lon}` (new tab). No map picker (later version, APP-CONCEPT §5 "admin console extras").
- **Amended (S0-138, Fri 16 Oct 2026)** beside the form, a **read-only map preview** (about 340 × 340 px, MapLibre GL JS with the app's OpenFreeMap style, no interaction beyond zoom): the reference point and the geofence polygon or the fallback circle, redrawn as the fields change; the tile host is added to the console CSP `img-src`/`connect-src` (08 to confirm). Still no map picker.
  *As built, Wed 23 Dec 2026 (ADR 0025):* MapLibre GL JS with the app's bundled style and the `map.*` URLs of the public config, our own tiles only (the `openfreemap` fallback draws nothing here: the CSP allows no third party). Where there is no usable config or no WebGL, a sentence replaces the map.

**Places (`/campuses/:id`, "Gates and pickup points" tab):** `places` rows with `campus_id` = this campus.
| Field | Rule | Tag |
|---|---|---|
| `kind` | `campus_gate` (Core): a drop-off / pick-up point at this campus, offered to drivers for trips from this campus and as the arrival point of trips to it; `landmark` (X7): a named public place for place-name search, `campus_id` null | Core / X7 |
| `name` | 3–120 chars ("Main gate", "Car park P2") | |
| `locality`, `district` | the locality label and one of 02 §6.2.2's `Beirut`, `Metn`, `Kesrouan`, `Baabda`, `Koura`, `Tripoli`, `Saida`, `Zahle`, `Other`: a gate at CLN is `Koura`, at CLS `Saida`, at CZB or CZB-TAA `Zahle`, at CST `Metn`, at the Beirut campuses `Beirut` (RQ-12 done by 02) | |
| `location` | Lebanon bounding box; a `campus_gate` must be ≤ 1,000 m from its campus point (`gate_too_far`) | |
| `active` | deactivate only, never delete (trips reference places) | |

- **As built (Wed 23 Dec 2026, C07 part 3):** `admin_list_places(p_campus_id, p_kind)` (moderator or admin) returns the places of a campus and/or a kind, closed ones too, at most 500: `id`, `name`, `kind`, `locality`, `district`, `location` (GeoJSON Point), `campus_id`, `campus_code`, `active`, `updated_at`. `admin_upsert_place` and `admin_set_place_active` are admin-only with a reason. The place object takes `id` (update), `kind` and `campus_id` (create only; a `campus_gate` needs its campus, any other kind refuses one), `name`, `locality`, `district` and `location`; `active` is changed by `admin_set_place_active` only, which never deletes. `gate_too_far` is a 400 with `detail` `{distance_m, max_m: 1000}`, on create and when the gate's point changes (posting back the unchanged point is not checked again). `version_conflict` as for campuses. The audit rows `place.create`, `place.update`, `place.activate` and `place.deactivate` hold the changed fields (a move as `moved_m` in metres, the campus as its code, a refused value as `"withheld"`). No foreign key references `places` (trip stops keep their own copy of the point; the read helpers that label a stop read active places live, so a label can change, never a stored point), so deactivating a gate has no count to show first.
- RPCs: `admin_upsert_place(place jsonb, expected_updated_at, reason)`, `admin_set_place_active(place_id, active, reason)`. Deactivating a gate used by future stops is allowed (stops keep their copied point, data-model to confirm) and shows the count first.
- **Seed:** no `campus_gate` rows (OQ-C9 default: trips end at the reference point). The one gate OSM maps (at CLS) is a hint for the admin, entered here only once USJ confirms it.
- X7 adds a "Named places" tab listing `landmark` rows (no campus), same form.

**Acceptance:** [ ] a gate 1.2 km from its campus point (CST in the test) is refused; [ ] with all 9 seeded campuses active, a driver can publish to each of them and nothing returns `single_campus_v1` (the code no longer exists); [ ] closing a campus with a future trip occurrence, an active series or an open pin (one test each) returns `campus_in_use` with the count; closing one with none removes it from `search_trips` and the "Where to?" list at the next read, and its row and history stay; [ ] the list's per-campus counts equal the seed's; [ ] a code the 02 CHECK refuses (`C1`, `ABCDEFG-H`) is refused by the form and by the RPC; [ ] "Use a circle" on CST saves `geofence = null` and the list then shows "fallback circle"; [ ] a sixth alias, or one longer than 40 characters, returns `invalid_input`; [ ] a moderator sees the page read-only and the RPCs return `forbidden`; [ ] every change writes `campus.create` / `campus.update` / `place.create` / `place.update` / `place.deactivate`.

### 9.8 Calendar: holidays and closures (Core)
**Purpose:** the dates repeating trips skip (APP-CONCEPT §2: "public and USJ holidays are skipped automatically") and campus closures. **Table:** `holidays` (section 02 §6.2.3; enum `holiday_kind` = `public`, `usj`, `closure`):
| Field | Rule |
|---|---|
| `local_date` | a local date (Asia/Beirut); unique per (date, campus scope) |
| `kind` | `public` · `usj` · `closure` |
| `name` | 3–120 chars ("Independence Day", "Campus closed: security") |
| `campus_id` | null = every campus (public and USJ holidays); a campus id = that campus only (a closure of one campus never touches the others, 03 §3.2) |
| `confirmed` | boolean; false for dates that depend on the moon (Eid) |
| `source_url`, `note` | optional; note ≤ 300 chars |

- **Seed:** the 2026-27 USJ calendar (`https://www.usj.edu.lb/pdf/calendrier27.pdf`, research 02 [V]) and the Lebanese public holidays in it; Eid al-Fitr (10–11 Mar 2027) with `confirmed = false`.
- **RPCs:** `admin_upsert_holiday(p_holiday jsonb, p_cancel_booked boolean, p_reason, p_dry_run boolean)`, `admin_delete_holiday(p_id, p_reason)` (02 names; 03 §4.12). A date in the past cannot be created, edited or deleted (`past_date`); duplicates → `duplicate_holiday`.
- *As built Wed 23 Dec 2026 (B44, the database side; decisions log):* also `admin_list_holidays(p_campus_id)`; `p_holiday` keys are `id` (an update), `local_date`, `campus_id`, `name`, `kind`, `confirmed`, `source_url`, `note`, with the date and campus fixed after create; `source_url` is https only (R-6); a dry run needs no reason; a one-off trip counts as an occurrence; only trips not yet left are touched.
- *As built Wed 23 Dec 2026 (B44, the Calendar page):* the box is ticked only for a new closure, never on an edit; the page lists the academic year from 1 September and later.
- **Effect on trips (AC-15):**
  - The materialisation job skips the date from its next run (03 §6).
  - Occurrences **already materialised** on that date, to or from the row's campus (every campus when `campus_id` is null), are listed by the dry run ("N trip occurrences with M booked passengers already exist on this date"). Section 03 §3.2 applies on save: the ones **without a booking** are cancelled (reason `holiday`, no mark) and the drivers of **booked** ones get `trip.holiday_prompt` (keep or cancel). The booked ones are cancelled too only if the admin ticks "Also cancel the booked occurrences" (`p_cancel_booked = true`; ticked by default for `closure`, unticked for holidays; typed confirmation `CANCEL DAY`); they are then system cancellations with `cancel_reason = 'holiday'` (02 enum): no reliability mark, full return of held money (X6), every driver and passenger notified.
  - Deleting an exception lets the next run materialise that date if it is inside the horizon; nothing cancelled earlier is restored.
- **View:** a list grouped by month for the academic year, with kind, the campus ("All campuses" or the `short_name`) and "to be confirmed" (`confirmed = false`) badges; `CampusFilter` shows the rows that apply to one campus (its own and the all-campus rows). No calendar grid needed.
- **Acceptance:** [ ] a Mon–Fri series skips a seeded Monday holiday at the next materialisation; [ ] a holiday added for a date that already has occurrences cancels the empty ones, prompts the drivers of the booked ones and leaves the booked ones untouched unless the box is ticked; [ ] a `closure` with the box ticked cancels every occurrence of that date with `cancel_reason = 'holiday'` and no `reliability_events` row; [ ] a `closure` for one campus cancels only that campus's occurrences of the date, and trips to another campus that day are untouched.

### 9.9 Rules (Core; X6; the late-arrival and arrival groups Core since Thu 8 Oct 2026, S0-58)
**Purpose:** the cancellation, no-show, late-arrival and contest thresholds, and the request and matching limits. **Mechanism:** `VersionedSettingsForm` over the settings registry (§11), keys from `03-domain-logic.md` §1.6. Moderators see the page read-only (useful when explaining a decision).

| Group | Keys (03 §1.6 names) | Default (APP-CONCEPT / 03) | Editable | Tag |
|---|---|---|---|---|
| Cancellations | `cancel.passenger_late_before` · `cancel.driver_late_before` · `cancel.driver_reason_max_chars` | 2 h · 12 h · 140 | ✅ · ✅ · read-only | Core |
| No-shows and contests | `noshow.absent_after_pickup` · `noshow.driver_report_after_pickup` · `contest.window` | 5 min · 15 min · 24 h | ✅ | Core |
| Requests | `request.expiry_before_departure` · `request.ttl` · `request.max_pending_per_passenger` · `request.max_created_per_day` · `invite.max_pending_per_trip` | 15 min (student answer, 28 Sep 2026; was 60 min) · 12 h · 5 · 20 · 8 | ✅ (a change of `request.expiry_before_departure` runs the same pair check as the row below: it must stay < `trip.publish_min_lead`; verifier fix, 28 Sep 2026) | Core |
| Trips and matching | `trip.publish_horizon` · `trip.publish_min_lead` · `trip.min_lead` · `match.time_window_min` · `match.max_detour_s` · `match.corridor_radius_m` (`campus.multi_enabled` removed by the campus update of 2 Oct 2026, AC-14) | 7 days · 30 min (student answer, 28 Sep 2026; was 90 min) · 15 min · 30 · 1200 · 3000 | ✅ (server checks `trip.publish_min_lead > request.expiry_before_departure`, 30 > 15 by default, outside the demo profile, 03 DL-16) | Core |
| Retention (read-only, stated in the privacy notice) | `chat.read_only_after_trip` · `chat.purge_after_trip` · `reliability.window` | 24 h (a week since S0-126, as built in B35) · 30 days · 12 months | read-only | Core |
| Moderation | `moderation.first_action_target_h` · `moderation.contest_target_h` · `moderation.suspend_days` · `moderation.ban_requires_admin` | 48 · 120 · [7, 30] · true | ✅ · ✅ · read-only · read-only | Core |
| Late arrival | `late.grace_s` · `late.full_refund_after_s` · `late.half_refund_pct` | 300 · 900 · 50 | ✅ (server checks `grace < full_refund_after`); the marks apply from core B38c (S0-58; was X2), the refund percentage moves money only from X6 | Core (S0-58; was X2) |
| Arrival | `trip.auto_close_after` · `trip.arrival_reminder_after` · `arrival.too_early_floor_s` · `arrival.too_early_leg_factor` | +2 h · +30 min · 300 · 0.5 | ✅ | Core (S0-58; was X2) |
| Money | `cancel.passenger_late_fee_pct` · `release.t1_window` · `release.t2_window` · `series.max_unfunded_renewals` · `series.renewal_funds_deadline` | 50 · 60 min · 24 h · 2 · 12 h | ✅ | X6 |

- **Which bookings a change affects:** the cancellation, no-show, late-arrival and release values are copied into `bookings.rules_snapshot` at acceptance (03 §1.6), so a change applies to bookings accepted after the save. Request, horizon and matching values apply to the next operation. Each group shows its "applies to" line.
- The APP-CONCEPT fixed rules that are not tunable (driver cancellation always refunds passengers in full; "Absent" gives 100 % to the driver; 1–4 seats) are shown as read-only text under "Fixed by the product rules".
- As built (B45): below the settings, admins see **Reference data**: the faculty list and the legal text versions. Publishing shows the kind, version and title and takes a reason; a charter or privacy notice also takes the typed word `PUBLISH`. A refusal keeps the dialog and the typed text.
- *As built Fri 18 Dec 2026, B45 part 2:* `/rules` (C09) and `/settings` (C10) are one `VersionedSettingsForm` over `admin_list_settings`, each page narrowed to its groups (C09 the 14 rules groups of this section, C10 every other group; C10 tells a moderator it is for admins and reads nothing). The diff of old → new values is the body of the `ReasonDialog` (one step, not a separate dialog before it); a save sends only the changed keys, each with the `expected_version` it was read at, and a `version_conflict` reads the registry again and names the key. The form checks a value against its `value_schema` with a small checker in `@cousj/schemas` (`settingValueIssue`), not generated zod; a list or object key is edited as JSON. Not yet: a sidebar link to the two pages, the history drawer (`admin_settings_history`), the "applies to" lines, the shared bounds fixture file (§11) and the System (read-only facts) group.
- **Acceptance:** [ ] setting `cancel.passenger_late_before` to 3 h changes the rule for a booking accepted after the save and not for one accepted before (pgTAP on the snapshot); [ ] a value outside bounds returns `invalid_input` with the bound; [ ] a moderator's save returns `forbidden`; [ ] two admins saving the same key: the second gets `version_conflict`.

### 9.10 App settings (Core; feature flags X1–X7; X2, X5 groups; the live-location switch and the timing profile Core since Thu 8 Oct 2026, S0-58)
Admin only. `VersionedSettingsForm` groups, plus read-only system facts.
| Group | Keys | Rules | Tag |
|---|---|---|---|
| System (read-only) | `app.env` (section 01), API URL, IdP issuer, console build (git SHA), database migration version, `app.staff_mfa_required` state, `wallet.provider` | — | Core |
| Public app config (01 class C4, read by `get_public_config()`, `visibility = 'public'`) | `auth.provider` (`keycloak` · `azure`), `app.min_version` (semver `^\d+\.\d+\.\d+$`, per platform), `app.maintenance`, `app.environment_label` (≤ 60 chars or empty), `map.tiles_source` (`self` · `openfreemap`), `map.tiles_url`, `map.glyphs_url`, `map.sprite_url` (https; `map.tiles_url` may also be `pmtiles://https://<host>/<path>.pmtiles`, the self-hosted archive, with no user, query or fragment, 04 §4.1) | `auth.provider = keycloak` is refused when `app.env = 'production'` (`non_production_only`); every change audited; this is how the staging demo switches to the real Microsoft sign-in page (01 §8) | Core |
| Support contact | `support.contact_email` (shown to sanctioned members for appeals) | valid e-mail; empty allowed only outside production | Core |
| ETA | `eta.tod_factors` (04 §3.4): `{windows: [{days: [1–7], start: "HH:MM", end: "HH:MM", factor: 1.00–3.00}], otherwise: 1.00–3.00}` (as built, B15 part 3a: the list became `windows`, and `otherwise` covers every hour no window does; an all-campus public or USJ holiday counts as day 7), Asia/Beirut; the routing section sets the defaults | ≤ 24 windows (≤ 8 until B15: the seeds alone are 10); no overlap on a day; start < end, an end of "24:00" allowed; two decimals | Core |
| Features | `features.vehicles` (X1), `features.photos` (X1, profile photos, apart from the cars; added Sun 27 Dec 2026), `features.live_location` (Core, B38a: the privacy kill switch of the Live location row, S0-58; was X2), `features.live_traffic` (X2, the See live traffic button, 05 M36; added Mon 28 Dec 2026), `features.pricing` (X3), `features.impact` (X3, Your impact and the Impact USJ block, apart from the prices; added Thu 31 Dec 2026), `features.ratings` (X4), `features.urgence` (X5), `features.instant_booking`, `features.saved_searches`, `features.group_chat`, `features.notification_preferences`, `features.place_search`, `features.offline_card`, `features.admin_stats` (X7) (03 §1.6) | Each key is `editable = false` in the registry until its own step's migration sets it to `true`, so no flag can be turned on before its feature is built; turning one off hides the feature in the app at the next read; `features.wallet` and `wallet.enabled` are **not** here (§9.15) | Core (`features.live_location`); X1–X7 |
| Timing profile | `profile` = `standard` · `demo` (short windows, 03 §1.6) | Refused in production (`non_production_only`); the whole console shows a "DEMO TIMINGS" badge while on | Core (S0-58; was X2) |
| Live location | `features.live_location` doubles as the privacy kill switch for live sharing | Turning it off ends every active live session at once (`switched_off`) and refuses new ones (`start_live_session`) and the `geofence` arrival source (03 §1.6, §3.16, §4.7; 05 §4.5; 08 L-5), as before S0-58; publishing still needs the live consent (03 §4.2 step 11). ON from B38a; the one stated exception to "Core never branches on flags" (S0-58) | Core (S0-58; was X2) |
| Traffic provider | `traffic.provider` = `none` · `mapbox` (04 D4-7; Google and TomTom were rejected, 04 §3.6); `traffic.monthly_cap` (integer ≥ 0, default 9,000) and the other `traffic.*` keys of 04 §9 (no live-interval key: the periodic live call was removed by the critic pass); read-only calls this month (from `private.traffic_api_usage`) and `key_configured` | The API key itself is an Edge Function secret, never shown or edited here; choosing a provider whose key is missing → `invalid_input` (`rule: key_missing`) | X2 |
| Emergency numbers | `urgence.numbers`: ordered list of `{number: "^[0-9]{3,8}$", label (3–40), service (3–60), source_url (https), checked_on (date)}`; seed 112 police (ISF), 140 Lebanese Red Cross, 125 Civil Defence with their sources (research 09 §7.1 [V]) | **112 must stay first and cannot be removed** (`required_112`); every row needs `source_url` and `checked_on` | X5 |

*As built Fri 18 Dec 2026, B45 part 2c:* `admin_update_settings` refuses `auth.provider = keycloak`, `profile = demo` and an empty `support.contact_email` when the database setting `app.env` (written by `deploy.sh`, 01 §8) is `production` (`invalid_input`, rule `non_production_only`); an unset `app.env` counts as not production. `eta.tod_factors`, `notify.quiet_hours`, `trip.local_time_window` and `trip.pin_distance_km` have their shape rules in `private.check_setting_rules` and are editable again: quiet hours are `{start, end, low_priority_only: true}` (an end before the start wraps midnight; equal times are refused; `false` is refused because no reader honours it yet), the local time window is `{start, end}` with `start < end`, inside 05:00 to 22:59 (the series and pin CHECKs hard-wire that window, so the setting may only narrow it), the pin distance is `{min, max}` in km with `1 <= min < max <= 100` and two decimals at most. A seed `auth.provider = keycloak` already stored stays in production: the refusal blocks saves only. The shared bounds fixture file of §11 is not built yet.

**Acceptance:** [ ] removing 112 returns `required_112`; [ ] `profile = demo` is refused when `app.env = 'production'`; [ ] the traffic key never appears in any RPC response (grep of the response).

### 9.11 Audit log (Core, admin)
- **List:** `admin_list_audit(filter, cursor, limit)`; filters: date range (default last 7 days, max 366 days), actor (a staff member picked from the staff list), action prefix (`moderation.`, `role.`, `settings.`, `pricing.`, `wallet.`, `report.`, `user.`…), entity type, entity id. Newest first, keyset on `(at, id)`.
- **Row:** time, actor (`UserChip` or "system" / "deployment"), action, entity, reason (truncated).
- **Detail sheet:** the full reason and the `diff` as escaped JSON; a link to the entity when a console page exists for it.
- **Not in v1:** export, deletion, editing (none exists), alerting.
- *As built Wed 23 Dec 2026, B20:* `p_filter` is `{from, to, actor_id, action, entity, entity_id}` (Beirut dates; `action` is a prefix), `p_cursor` is `{at, id}`, at most 50 rows; a row is `{id, at, actor, action, entity, entity_id, reason, diff, withheld}`. Each read writes `audit.view` with the filter used (`entity_id` only when it is a uuid). An admin who is a party (R-11) does not get the rows of a report or contest about them, nor the cancellation a block made of their booking, nor an `audit.view` that asked for one of those (no admin gets a block's cancellation, or a read asking for it, once the 12-month job has removed the booking's members); a decision about them (with the role a ban revoked), or one that closed their report, is `withheld` (no actor, reason or diff, and no match on the actor filter). *As built Thu 24 Dec 2026, B43:* once the 12-month job has deleted a report or contest, nobody can tell who was a party to it, so no admin gets its rows or another admin's search that named it, and every decision that closed it (or whose own row is gone) is `withheld`; the member page and a report's audit rows withhold that decision the same way, and a report kept past its 12 months shows its resolution reason only to whoever closed it. Whoever made a decision still reads it: a standing ban's reason after its report is deleted is visible only to the admin who gave it, which bears on lift decisions. Another admin's search by an id that names nothing is left out.
- *As built Thu 24 Dec 2026, B40:* a `trip.security_cancel` row is `withheld` from an admin who drove, rode, asked to ride, held a weekly seat or filed a report in any trip that action took, or is a party to a report it named.
  With `series_future` the series' standing weekly seats end too, and their holders get `series_booking.ended` in the same single push.
- *As built Wed 23 Dec 2026, B20 (the page):* filters apply on Apply only and a focus never reads again, since each read is audited; the action filter offers one prefix per area; the sheet links to a report, member, contest, campus or the settings, and to nothing for other entities.
- **Acceptance:** [ ] every RPC in §10 appears with its action code after the E2E suite runs (a coverage test compares the catalogue with the codes found); [ ] a moderator calling `admin_list_audit` gets `forbidden`; [ ] `update audit_log` as the database's `authenticated` role fails, and as the owner the trigger raises.

### 9.12 Cost sharing: pricing (X3, admin)
- **Amended (S0-139, Fri 16 Oct 2026)** no **Fuel price queue**: a fetched row that passes the hard checks becomes `approved` automatically (actor "system", audited `pricing.fuel_auto_approved`); a row failing them stays `rejected` and every admin gets `staff.fuel_price_failed`; the last approved price stays in force. Tabs: Fuel (the price in use with its date, then the past weeks, read-only), Electricity, Exchange rate, Cost-share rules. `admin_approve_fuel_price` remains only as the manual override when the automatic fetch is down.
- *Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* `admin_approve_fuel_price` and `admin_reject_fuel_price` decide a table held past the jump bound; a manual entry is exempt from the date checks; a settings save may keep a frozen row that has since been superseded.
- *As built Sat 26 Dec 2026 (B69, the console's `/pricing`):* the page is the fuel tab alone, read only except Approve and Reject on a held table, with no snapshot download. An approval runs the value checks again against the prices then in force and may answer `fuel_price_invalid`. The manual fuel entry form (one grade, approved on entry, shown under the weeks rather than behind an "Enter a price" button) and the Cost-share rules preview calculator were added Sun 27 Dec 2026; the Cost-share rules tab is built (it lists old → new values in the reason dialog and publishes only a changed form); Electricity and Exchange rate are built (Sun 27 Dec 2026): the in-force month and the 45-day note are shown for each altitude, and the month is typed as YYYY-MM.
Tabs: **Fuel price queue**, **Fuel history**, **Electricity**, **Exchange rate**, **Cost-share rules**. The pricing section (04) owns the formula and section 02 the table shapes (`fuel_prices`, `electricity_prices`, `fx_rates`, `pricing_settings`); this page is the editor.

*Amended Sat 26 Dec 2026 (B68, the PC manager for the student):* C12 has no « Download snapshot » button, and C14's Impact block is per semester only, with no period or campus filter.

**Fuel price queue:** rows of `fuel_prices` with `status = 'pending'`, produced by the IPT pipeline (PLAN PRC-1: IPT « Weekly Fuel Prices » fetched hourly; hard checks reject; everything else waits for one admin approval).
- Columns: grade (`ron95` is the one used; `ron98` and `diesel` shown for context), price in LBP per 20 L and per litre, the equivalent in USD at the exchange rate in force, effective date, decision number, source and `source_url`, fetched at, **the difference with the last approved value (%)**, the soft-check notes (for example "change above 5 %", "single source", "backfill", "no decision number"), and a **"Download snapshot"** link to the raw page kept in the `fuel-snapshots` bucket (section 01; admins only), created as a signed URL with the download option so the fetched HTML is saved as a file and never rendered on our API origin [I].
- Actions: **Approve** / **Reject**, both with a reason: `admin_approve_fuel_price(fuel_price_id, reason)` / `admin_reject_fuel_price(fuel_price_id, reason)` (02/04 names).
- Rules: only `pending` rows (`invalid_state`); an approval whose effective date is older than the last approved one for that grade is refused (`stale_price`); approving supersedes the previous approved row from its effective date; bookings already accepted keep their locked price (APP-CONCEPT: "the passenger pays the price they saw").
- **Manual entry** (AC-10): grade, LBP per 20 L, effective date, decision number (optional), `source_url` (required, https), reason → `admin_enter_fuel_price(...)`; the same hard checks as the feed (for example every grade between 500,000 and 10,000,000 LBP per 20 L, a date not in the future, research 11 §1.6) → `fuel_price_invalid` (section 04's code) with the check name in `detail`; the row is approved on entry with `source = 'admin'`.
- Admins get `staff.fuel_price_pending` when a row enters the queue.

**Fuel history:** approved, rejected and superseded rows with decider, decision time and reason. A table, no chart (charts are a later version).

**Electricity (EV cars):** `electricity_prices` rows (02 §6.11.4), one per month and tier: `period_month`, `tier` (`urban_below_700m` default, `rural_above_700m`), `price_lbp_per_kwh`, `source_url`, `decided_by`, `reason`. Entry: `admin_set_electricity_price(period_month, tier, price_lbp_per_kwh, source_url, reason)` (02/04 name), approved on entry; bounds 1,000–500,000 LBP per kWh [I]; a month in the future is refused. The seed carries the latest published official generator tariff at build time (August 2026: 48,241 LBP/kWh for cities or below 700 m, research 11 §2.6 [V, secondary]). The page shows "Tariff in force: <month>" and an amber note when the newest month is more than 45 days old.

**Exchange rate:** `fx_rates` rows (section 02 table 36, same `price_status` life cycle as fuel): LBP per US$, effective date, `source_url`, status. Seed 89,500 (BDL, research 11 [V]). Manual entry `admin_set_fx_rate(p_rate_lbp_per_usd, p_effective_on, p_source_url, p_reason)` (02/04 name) is approved on entry (bounds 1,000–1,000,000); v1 has no import job, so no pending FX rows. Each booking keeps the `fx_rate_id` frozen at acceptance (02).

**Cost-share rules** (`pricing_settings`, versioned and append-only: every save is a new version with a reason; `admin_publish_pricing_settings(body, expected_version, reason)`, 02/04 name):
| Field | Default | Bounds | Source |
|---|---|---|---|
| `driver_weight` | 0.5 | 0–1, step 0.05 | APP-CONCEPT §2 |
| `min_seat_minor` | 100 (US$1.00) | 50–500 | APP-CONCEPT §2 |
| `rounding_step_minor` (always rounded **down**) | 5 (US$0.05) | one of 1, 5, 10 (02 §6.11.6) | APP-CONCEPT §2 |
| `peak_factor` | 1.14 | 1.00–1.50 | research 11 §2.3 |
| `peak_windows` | Mon–Fri 06:30–09:30 and 15:30–19:00, Asia/Beirut | ≤ 6 windows, start < end, no overlap per day | research 11 §2.3 |
| `rw_factor_epa` · `rw_factor_wltp` · `rw_factor_nedc` | 1.00 · 1.20 · 1.40 | each 1.00–2.00 | research 11 §2.3 |
| `full_cost_usd_per_km` (the legal ceiling coefficient) | **0.4616** (seeded, section 04 D4-13 / §7.3; USJ legal to confirm, 02 DQ-1) | 0.05–2.00 | a published per-km full cost table, with its source text `full_cost_source` required (02) |
| `frozen_fuel_price_id` | empty | an approved `fuel_prices` row | AC-10 |

- The seed fills `full_cost_usd_per_km`; if an admin ever clears it, the page shows a red "Required before cost sharing can be switched on" notice and the server refuses `features.pricing = true` (`invalid_input`, `rule: full_cost_missing`).
- **Preview calculator** under the form: inputs km, energy (`fuel` with L/100 km, or `ev` with kWh/100 km), weekday and local departure time, paid passengers 1–4. It calls `admin_preview_seat_share(draft_settings, sample)`, which runs **the same server function as production pricing** with the draft values and returns the breakdown (energy cost, peak factor applied or not, divisor = passengers + driver weight, raw share, after floor, after rounding, trip total vs the legal ceiling, final share per seat). The console computes nothing itself.
  *As built (Sun 27 Dec 2026, B69), database part:* `admin_preview_seat_share(p_body, p_sample)`; `p_body` is the publish's eleven fields under the same checks, `p_sample` is `{km, energy, per_100km, weekday (1 = Monday), time, passengers}`. A rush-hour window holds the departure from its start up to its end; the sample has no date or drive time, so holidays, the region and the drive's end are not applied. It also returns the share after the rounding step and after the minimum, before the ceiling. 60 calls in 10 minutes (`limits.price_previews_per_10min`); saves no rule; each call is audited `pricing.preview` (who and when, no figure). The calculator sits under the form and asks only when its button is pressed; an answer is dropped as soon as the form or the sample changes.
- The freeze is the `frozen_fuel_price_id` field above (AC-10).

**Acceptance:** [ ] a pending IPT row with a 25 % jump shows "change above 5 %" and is priced nowhere until approved; [ ] approving it with a reason writes `fuel_price.approve`; a booking accepted before keeps its locked amount; [ ] a manual entry of 143,300 LBP per 20 L (the real typo, PLAN F27) is refused by the hard check; [ ] the preview for PLAN's golden cases equals the pricing section's pgTAP golden values; [ ] saving pricing settings creates version n+1 and `bookings` accepted afterwards reference it.

### 9.13 Vehicle review (X3, AC-13)
- **Amended (S0-139, Fri 16 Oct 2026)** the only reason that flags a car is `category_fallback` (the model was not found); `heavy_category`, `category_model_mismatch` and `recent_vehicle_change` no longer flag. Layout: the list (driver, car as typed, category chosen) and the Decide panel (S0-136) with Approve, Downgrade ("Lower to a smaller category") or Reject, the reason, one button.
**Purpose:** check car consumption values that could inflate cost shares (research 11 §2.7). **Queue:** `vehicles` with `review_status = 'pending'` (section 02 enum `vehicle_review_status` = `not_required`, `pending`, `approved`, `downgraded`, `rejected`).
- Reasons (set by the vehicle-creation logic, pricing/vehicles section): `category_fallback` ("I can't find my model"), `heavy_category` (Pick-up, Large SUV / 4×4, or above 12 L/100 km), `category_model_mismatch`, `recent_vehicle_change` (< 30 days) (stored in 02 `vehicles.review_reasons`).
- Row: owner (`UserChip`), make and model as typed, year, the chosen `vehicle_models` row (label, L/100 km or kWh/100 km, dataset and factor, e.g. "ADEME WLTP 5.73 × 1.20"), category, reasons, created at (v1 has no car photo).
- Actions (reason required) → `admin_decide_vehicle_review(p_vehicle_id, p_decision, p_category, p_reason)`, `p_decision` ∈ `approve`, `downgrade`, `reject`:
  - **Approve**: `review_status = 'approved'`, the value stands;
  - **Downgrade**: choose a smaller `vehicle_category` (02 enum); the category default replaces the value (`consumption_source = 'category'`) and the status becomes `downgraded`;
  - **Reject**: `review_status = 'rejected'`; the vehicle cannot be used for paid trips; the driver is asked to choose again.
  The driver is notified of the outcome.
- Until approved, the price (from X3) uses the lower of the row's value and the "city car / compact" default of 7.7 L/100 km (research 11 §2.7); the page states this. The queue ships with X3 (AC-13).
- **Acceptance:** [ ] a "Kia Picanto" typed with the "Large SUV / 4×4" category arrives with `category_model_mismatch`; [ ] downgrading changes the next quote, not an accepted booking's locked amount; [ ] a moderator can decide; a member cannot.

*As built (B59, server; Sun 27 Dec 2026):* `admin_list_vehicle_reviews()` answers at most 100 pending cars, oldest first, without the plate or the caller's own car; a moderator also sees no other staff member's car and cannot decide one (R-11), an admin can. `admin_decide_vehicle_review(p_vehicle_id, p_vehicle_model_id, p_model_year, p_decision, p_reason, p_category)`: a car changed since it was read is `version_conflict`; downgrade takes a category default that burns less; a new plate or year reopens an approved or downgraded car and never lifts a rejection. The price functions do not read the status yet.

*As built (B59, page; Sun 27 Dec 2026):* `/car-reviews`, in the menu only while `features.vehicles` is on; one row per waiting car (added, driver, car, category, year) and one dialog: approve, lower to a category, or reject, with a reason.

### 9.14 Stats and Impact USJ (X3 block; X7 metrics)
*Amended Thu 24 Dec 2026 (B68, `x3-pricing-impact.md`):* X3's Impact block shows the published semester totals, without period or campus filters.

**Data:** `admin_stats(from, to, campus_id)` returns aggregates only. Period presets: last 7 days, last 30 days, since 1 Sep of the academic year, custom (≤ 366 days). **Campus** (AC-19): `CampusFilter` picks every campus (null, the default) or one; a "By campus" table under each block gives one row per campus (active ones first, closed ones that had trips in the period after), from the trips' `campus_id`.

**Impact USJ (X3):**
| Figure | Definition |
|---|---|
| Km shared | the pricing/impact section's `impact_totals(from, to)` |
| CO₂ avoided (kg, "estimate") | same function, with its method version and factors shown read-only in a "How it's calculated" panel |
| Money saved (USD) | same function |
| Completed trips, passenger trips | counts |

**As built (B72):** `admin_stats` carries `impact`: null while `features.impact` is off, else the semester's first day, the closed day and exactly `private.impact_community(now())`; the block shows rides, km, CO₂ and money ("Not available yet" rather than zero), rounded as the app rounds them. Because the page is X7's, the block also needs `features.admin_stats`. The paragraph below is the earlier design. The console shows exactly what `impact_totals` returns; the acceptance test checks that the app's Impact USJ figure and the console's are equal for the same period. The per-campus Impact rows need `impact_totals` to take a campus (RQ-14 to 04); until it does, the Impact block shows every campus together and its "By campus" table is hidden. Factors are not editable in the console in v1 (editing emission factors is a later version, PLAN L3).

**Operational metrics (X7):** members (total, by member role (stored for these totals only, S0-37; AC-20; never shown to members), new in period), active members (≥ 1 trip), active drivers (with a campus picked: members with ≥ 1 trip to or from it); trips published / completed / cancelled by driver / cancelled late; seats offered / booked / fill rate; requests created / accepted / declined / expired / withdrawn; reliability events by kind; reports opened / closed / median hours to first action; sanctions by type; wallet totals when X6 is on (top-ups, released, returned, active holds; in the admin's response only).
- **Small numbers:** in any breakdown (by member role, by kind, by campus), a count from 1 to 4 displays as "< 5" [I, k = 5]; with one campus picked there is no role breakdown, so a small campus cannot single anyone out (amended Sat 26 Dec 2026, B95) [I].
- Numbers only, in tables; no charts, no CSV (later version L3).
- **As built (B95), its flag:** the design named no flag for this page. Like every extra it is off behind `features.admin_stats` (decided by Claude, Thu 24 Dec 2026): the menu entry is hidden, the page says it is off, and `admin_stats` refuses with `invalid_input` (`not_available`).
- **As built (B95):** the server hides the counts, not the page. In the role split, when a cell is under 5 every cell of 5 or more shows "hidden" (and the split is left out when the total would still give the small ones), and the all-campus split is that of the accounts that exist now. By campus, the figures are grouped with those they can be worked out from (members, trips, seats, requests, reports and late cancellations together; no-shows, late arrivals and each kind of sanction on their own, and also kept back whenever the first group is, since they happen on its trips): once one campus has a count from 1 to 4, every campus's figures of that group read "hidden", zeros included, in the table and when that campus is picked, and no closed campus is listed, so that no total gives the small count away (the PC manager's condition of Sat 26 Dec 2026). The totals of every campus stay, except with a single open campus, and the late cancellations total when exactly 4 trips were cancelled late (each writes one, so "<5" would say 4). A picked campus has no role split. The by-campus figures are one table after the blocks, with the counts admin_stats gives per campus, not a table under each block.

**Acceptance:** [ ] the seeded period gives the known totals, for every campus together and for each seeded campus; [ ] the "By campus" rows add up to the all-campus totals for trip counts; [ ] no response field is per-user; [ ] a 3-member cell by role shows "< 5", and a 3-trip campus leaves the trip and seat figures of every campus "hidden".

### 9.15 Wallet: overview, kill switch, limits (X6, admin)

*As built (noted Sat 2 Jan 2027):* the console page is the off switch of paid rides only, and no build step turns
`features.wallet` on (`docs/design/review-log.md`, X6-6). This replaces "set by the X6 step's migration" below.

**Header:** « MODE TEST — fictitious money (MockWallet) » whenever the provider is the mock (R-14).

**Kill switch** (`wallet.enabled`, 03 §3.19, DL-15):
- Card: state ON/OFF, since when, by whom, reason.
- **Turn off:** `ReasonDialog` with the preview from `admin_wallet_overview()` ("N active holds totalling $X will be returned; bookings continue as free rides; withdrawals stay open") and typed confirmation `PAID RIDES OFF` → `admin_set_wallet_enabled(false, reason, confirm_text)`. Effects (domain/wallet sections): every open hold returned through the state machine; no new hold, no top-up; withdrawals still possible.
- **Turn on:** typed confirmation `PAID RIDES ON`; refused while invariants are red (`invalid_input`, `rule: invariants_red`), while `features.pricing` is off (`rule: pricing_off`) or while `features.wallet` is off (`rule: wallet_off`). *(As built, B87, Sun 27 Dec 2026.)*
- *As built, first console part (B87, Mon 28 Dec 2026):* `/wallet` holds the state and **Turn off** only. The state is read from `admin_list_settings`; the preview of holds (`admin_wallet_overview`) is not built, so the dialog says in words what happens and the page then says how many held shares were given back. Turning on stays a server call with no console control, and the dialog offers no ready-made reasons (§5.4) yet.
- The generic settings RPC refuses `wallet.enabled` (`setting_not_editable`): it can change only through this RPC.
- `features.wallet` (03 §1.6: the code path exists) is set by the X6 step's migration and is read-only in the console; `wallet.enabled` is the operational kill switch on top of it.

**Withdrawals pause** (AC-17, `wallet.withdrawals_paused`, default false): `admin_set_withdrawals_paused(paused, reason)`; while on, members see "Withdrawals are paused for maintenance"; the console shows a red banner on every wallet page.

**Invariants tile:** last run time and each check green/red (every journal sums to 0; no member account below 0; released + returned ≤ held for each hold; Σ active holds = the held accounts; research 10 §4.6). "Run now" → `admin_run_wallet_invariants()` (read-only computation, audited `wallet.invariants_run`).

**Limits** (`VersionedSettingsForm`, 03 §1.6 keys):
| Layer | Key | Value | Editable |
|---|---|---|---|
| Legal (BDL Basic Decision 13790, Art. 35, with its URL) | `wallet.legal.max_balance_minor` · `wallet.legal.max_inflow_month_minor` | US$3,000 · US$10,000 per month | read-only |
| Provider | from the adapter's `limits()` | shown | read-only |
| Product | `wallet.max_balance_minor` · `wallet.max_inflow_month_minor` | = legal by default | ✅, ≤ legal (`invalid_input`, `rule: legal_max`) |
| Product | `wallet.topup_presets_minor` · `wallet.topup_min_minor` · `wallet.withdraw_min_minor` | [500, 1000, 2000] · 100 · 100 | ✅ (1–4 presets, each ≥ min and ≤ max balance) |
| Product | `wallet.max_paid_trips_per_driver_day` | 2 (confirmed by the student, 28 Sep 2026) | ✅ 1–10 |

- The effective limit is the lowest of the three layers (research 10 §4.7); the page shows it per row.
- A note: "BDL Intermediate Circular 777 (21 Sep 2026) amends BD 13790; re-check the legal values before go-live" [U, research 12 §2.4].

**Acceptance:** [ ] turning the switch off with 3 seeded active holds returns all 3, the journals balance, the invariants stay green, and a member can still withdraw; [ ] setting the product balance to US$3,500 returns `invalid_input` `legal_max`; [ ] turning on with a forced red invariant returns `invalid_input`, `rule: invariants_red`.

### 9.16 Wallet: disputes and blocked releases (X6, admin)
**Tab "Payment disputes":** `disputes` with subject `payment` (02), and every other contest of §9.4 with money held (the same detail view, with money actions).
- Detail adds: held amount, current share at the final roster, the contest reason, both parties' dispute counts, the booking timeline (§9.4), the "How it's calculated" breakdown locked at acceptance (km, car consumption and source, fuel price and date, passengers).
- Decisions for `payment`, through `admin_resolve_dispute(...)` with 02's `dispute_decision`: **Release** (`release`: the full current share goes to the driver), **Refund** (`refund`: all back to the passenger), **Split** (`split`, with `p_driver_amount_minor` from US$0.05 up to the current share, a multiple of the rounding step; the rest returned). For the other subjects the money follows the outcome (§9.4). Reason mandatory; both notified.
- Rule: the wallet partner's rules may override ours in production (research 12 §2.4); the page shows the target service level (`moderation.contest_target_h`).

**Tab "Blocked releases":** holds in `release_blocked` (the payee rejected the funds or would exceed a limit; research 10 §4.3, BD 13790 Art. 35 Third 8(c)).
- Row: payee, payer, amount, blocked reason (`payee_rejected`, `payee_over_limit`), since.
- Actions: **Retry release** (`admin_retry_release(hold_id, reason, client_request_id)`) after the driver withdrew or accepted funds; **Refund the passenger** (`admin_refund_blocked_release(hold_id, reason, client_request_id)`).

**Acceptance:** [ ] a split of $0.80 on a $1.65 hold gives a balanced journal (driver +0.80, passenger +0.85); [ ] a split of $0.83 returns `invalid_input` (`rule: rounding_step`); [ ] a second resolve on the same dispute returns `invalid_state`; a retry with the same `client_request_id` returns the first result.

### 9.17 Wallet: ledger explorer (X6, admin, read-only)
- **Entry points:** "Open in ledger explorer" from a user, a booking in a dispute, or a search box accepting a booking id, hold id or journal id (UUID or number format checked client-side).
- **By member:** `admin_ledger_user(user_id, cursor)` (audit `ledger.view`) → accounts and balances (available, held, withdraw pending), holds (state, amounts, booking), journals (kind, time, actor, reason, **balanced ✓**), operations (top-ups, withdrawals, status).
- **By booking:** `admin_ledger_booking(booking_id)` → the booking's holds and journals.
- **Journal detail:** `admin_ledger_journal(journal_id)` → its entries (account, signed amount), the sum (must be 0).
- **No button changes anything on this page.** Corrections go through **Adjustments** on the wallet overview (AC-11): `admin_wallet_adjustment` creates a balanced `admin_adjust` journal (or, above US$20, a pending `wallet_adjustments` row that a different admin approves with `admin_approve_wallet_adjustment`). pgTAP asserts that no `admin_*` function updates `wallet_accounts` or `wallet_ledger` directly: money moves only through the wallet section's posting functions.
- **Acceptance:** [ ] PLAN's scene S13 (a late cancel at 50 %) shows as two balanced journals; [ ] every page load of a member's ledger writes one `ledger.view` row.

---

## 10. RPC catalogue

All in `public`, POST only, `security definer`, `set search_path = ''`, `revoke … from public, anon`, `grant execute … to authenticated`, starting with `private.require_staff(<min role>)` except `admin_whoami`. Names are proposals (see New names); the domain section owns the side effects.

| RPC | Min role | Main parameters | Returns | Audit action | Tag |
|---|---|---|---|---|---|
| `admin_whoami` | any signed-in | — | §4.2 step 4 | `console.access_denied` (non-staff) | P1 |
| `admin_session_start` | moderator | — | `{ started_at }` | `console.session_start` | P1 |
| `admin_overview` | moderator | `p_campus_id uuid null` (null = every campus) | tile counts (role-filtered) | — | Core |
| `admin_list_reports` | moderator | `p_filter jsonb`, `p_cursor text`, `p_limit int` | rows + `next_cursor` | — | Core |
| `admin_list_search_flags` | moderator | `p_day date null` (null = today in Beirut; at most 2 days back) | `{day, threshold, total, rows[{user_id, display_name, searches}]}`, at most 50 rows | `search_flag.view` | Core |
| `admin_get_report` | moderator | `p_report_id` | report DTO | `report.view` | Core |
| `admin_assign_report` | moderator | `p_report_id`, `p_assignee uuid null` | DTO | `report.assign` | Core |
| `admin_get_report_conversation` | moderator | `p_report_id`, `p_reason` | messages | `report.conversation_view` | Core |
| `admin_remove_message` | moderator | `p_report_id`, `p_message_id`, `p_reason`, `p_client_request_id` | — | `moderation.remove_message` | Core |
| `admin_dismiss_report` | moderator | `p_report_id`, `p_reason` | DTO | `report.dismiss` | Core |
| `admin_escalate_report` | moderator | `p_report_id`, `p_reason` | DTO | `report.escalate` | Core |
| `admin_reopen_report` | admin | `p_report_id`, `p_reason` | DTO | `report.reopen` | Core |
| `admin_preview_sanction` | moderator | `p_user_id`, `p_action` | impact counts | — | Core |
| `admin_apply_sanction` | moderator (ban: admin) | `p_user_id`, `p_action`, `p_reason`, `p_user_message`, `p_report_ids uuid[]`, `p_client_request_id`, `p_reason_code` (suspend and ban) | action + impact | `moderation.warn` / `.suspend` / `.ban` | Core |
| `admin_lift_sanction` | moderator (ban: admin) | `p_moderation_action_id`, `p_reason`, `p_client_request_id` | action | `moderation.lift` | Core |
| `admin_security_cancel` | moderator | `p_trip_id`, `p_scope`, `p_reason`, `p_user_message`, `p_report_ids`, `p_client_request_id` | counts | `trip.security_cancel` | Core |
| `admin_get_report_photo` (*as built Sun 27 Dec 2026, B59*) | moderator | `p_report_id` | the kept photo's object name | `report.view` | X1 |
| `admin_remove_content` | moderator | `p_kind`, `p_target_id`, `p_reason`, `p_user_message`, `p_report_ids`, `p_client_request_id` | — | `moderation.remove_content` | X1 |
| `admin_list_disputes` | moderator | `p_filter`, `p_cursor`, `p_limit` | rows | — | Core |
| `admin_get_dispute` | moderator | `p_dispute_id` | DTO incl. timeline | `dispute.view` | Core |
| `admin_resolve_dispute` | moderator (money held: admin) | `p_dispute_id`, `p_decision` (02 `dispute_decision`), `p_booking_status`, `p_marks`, `p_driver_amount_minor`, `p_reason`, `p_user_message`, `p_client_request_id` | DTO | `dispute.resolve` | Core / X6 |
| `admin_search_users` | moderator | `p_mode`, `p_query` | ≤ 20 rows + `more_results` | `user.search` | Core |
| `admin_get_user` | moderator | `p_user_id` | DTO (e-mail for admin; `verified` and the staff-only `verified_on`, the date the mark was earned, §9.5; *as built Fri 18 Dec 2026, B40 part 6:* `active_action_id`, the unlifted ban, else the running unlifted suspension that ends last, or null, for the Decide panel's lift; *as built Fri 18 Dec 2026, B41 part 3:* `reports.received_recent` and `reports.filed_recent`, the 20 newest report links each way (id, category, status, created_at; a report the caller is a party to is left out), and `sanctions`, the 50 newest moderation rows against the member (the reason and the actor withheld on the caller's own page and when the decision closed a report the caller is a party to); *as built Fri 18 Dec 2026, B41 part 5:* `reliability.late_arrivals`, the confirmed late-arrival marks of the 12-month window, beside `no_shows` and `late_cancellations`; *as built Wed 23 Dec 2026, B40:* each `sanctions` row also carries `reason_code`, the category the member is shown, withheld where the reason is) | `user.view` | Core |
| `admin_list_staff` | admin | — | rows | — | Core |
| `admin_grant_role` / `admin_revoke_role` | admin | `p_user_id`, `p_role`, `p_reason` | roles | `role.grant` / `role.revoke` | Core |
| `admin_list_campuses` | moderator | — | every `campuses` row + counts (§9.7 list view) | — | Core |
| `admin_upsert_campus` | admin | `p_campus jsonb`, `p_expected_updated_at`, `p_reason` | row | `campus.create` / `campus.update` | Core |
| `admin_upsert_place` | admin | `p_place jsonb`, `p_expected_updated_at`, `p_reason` | row | `place.create` / `place.update` | Core |
| `admin_set_place_active` | admin | `p_place_id`, `p_active`, `p_reason` | row | `place.activate` / `place.deactivate` | Core |
| `admin_upsert_holiday` | admin | `p_holiday jsonb`, `p_cancel_booked bool`, `p_reason`, `p_dry_run bool` | row + `existing_occurrences`, `booked_passengers` | `calendar.create` / `calendar.update` (+ `calendar.cancel_day`) | Core |
| `admin_delete_holiday` | admin | `p_id`, `p_reason` | — | `calendar.delete` | Core |
| `admin_list_faculties` | admin | — | every `faculties` row, closed ones too (*as built Wed 23 Dec 2026, B45*) | — | Core (reference data group of C10) |
| `admin_upsert_faculty` | admin | `p_faculty jsonb` (02 `faculties`: `code`, names, `kind`, `active`), `p_reason` | row | `faculty.upsert` | Core (reference data group of C10; *as built Wed 23 Dec 2026, B45:* only the keys given change, `campus_id` and `sort` too; no stale-save check) |
| `admin_list_legal_documents` | admin | — | every version without its body: kind, version, title, `requires_reacceptance`, `published_at` (*as built Wed 23 Dec 2026, B45*) | — | Core (reference data group of C10) |
| `admin_publish_legal_document` | admin | `p_kind` (02 `legal_document_kind`), `p_version`, `p_title`, `p_body_md`, `p_reason` (*as built Wed 23 Dec 2026, B45:* `p_title` added; publishes at once; a charter or privacy notice always sets `requires_reacceptance`, so every member, the admin too, accepts again, once both of the two have a published text; the version is `<kind prefix>@v<1 to 6 digits>`; a text still marked a draft ("draft" in the title; in the body, DRAFT, TODO, a draft mark or status line, or a [blank] that is not a link) is refused) | row | `legal_document.publish` | Core (reference data group of C10; a new charter or privacy version makes members re-accept, 03 §4.1) |
| `admin_list_settings` | moderator (rules groups), admin (all) | `p_group text null` | registry rows (§11) | — | Core |
| `admin_update_settings` | admin | `p_changes jsonb` (`[{key, value, expected_version}]`), `p_reason` | new versions | `settings.update` (one row per key) | Core |
| `admin_settings_history` | admin | `p_key` | versions (*as built Fri 18 Dec 2026, B45 part 2c:* the 100 newest `settings.update` audit rows of the key as `{version, old, new, reason, at}`, newest first, never who saved; a value the audit log withheld stays `withheld`; the seed value (version 1) has no row; `not_found` for an unknown key) | — | Core |
| `admin_list_audit` | admin | `p_filter`, `p_cursor`, `p_limit` | rows (§9.11) | `audit.view` (08: the read itself is audited) | Core |
| `admin_entity_audit` | moderator (entities they can open) | `p_entity`, `p_entity_id` | ≤ 20 rows (*as built Wed 23 Dec 2026, B20:* `p_entity` is `report`, `dispute` or `user`, any other is `invalid_input`. A contest's trail is its audit rows without `dispute.view`, and a party gets `not_found`. A member's trail is the decisions about them and, for an admin only, a deletion request and role changes; a decision the reader may not learn (about them, closing a report they are a party to or one since deleted, or one whose own row is gone, with the role revoked by such a ban) is left out, and the reader's own decisions stay. For a report: the 20 newest rows as `{action, actor, at, diff, reason}`, newest first, `actor` null for the system; the report's own rows without `report.view`, and the decisions that closed it: `moderation.warn`, `suspend` and `ban` found through `moderation_actions.report_ids` (same kind, moderator, reason and transaction time) and the `moderation.lift` of each; *since Thu 24 Dec 2026 (B40)* a decision that also closed a report the reader is a party to is left out, and `admin_get_report` gives no `resolution_reason` for it, unless the reader took it (the assignee stays visible); a reporter or target gets `not_found`; no audit row) | — | Core |
| `admin_list_fuel_prices` | admin | `p_status`, `p_cursor` | rows + diff + notes | — | X3 |
| `admin_approve_fuel_price` / `admin_reject_fuel_price` | admin | `p_fuel_price_id`, `p_reason` | row | `fuel_price.approve` / `.reject` | X3 |
| `admin_enter_fuel_price` | admin | grade, price, date, decision no, `p_source_url`, `p_reason` | row | `fuel_price.enter` | X3 |
| `admin_list_electricity_prices` / `admin_set_electricity_price` | admin | `period_month`, `tier`, price, `p_source_url`, `p_reason` | rows / row | `electricity_price.set` | X3 |
| `admin_list_fx_rates` / `admin_set_fx_rate` | admin | rate, date, `p_source_url`, `p_reason` | rows / row | `fx_rate.set` | X3 |
| `admin_get_pricing_settings` / `admin_publish_pricing_settings` | admin | `p_body`, `p_expected_version`, `p_reason` | version | `pricing.update` | X3 |
| `admin_preview_seat_share` | admin | `p_body jsonb`, `p_sample jsonb` | breakdown | `pricing.preview` | X3 |
| `admin_list_vehicle_reviews` / `admin_decide_vehicle_review` | moderator | `p_vehicle_id`, `p_decision`, `p_category`, `p_reason` | rows / row | `vehicle_review.approve` / `.downgrade` / `.reject` | X3 |
| `admin_stats` | moderator | `p_from date`, `p_to date`, `p_campus_id uuid null` | aggregates, incl. the "By campus" rows | — | X3 / X7 |
| `admin_wallet_overview` | admin | — | switch, invariants, counts, preview | — | X6 |
| `admin_set_wallet_enabled` | admin | `p_enabled`, `p_reason`, `p_confirm_text` | state | `wallet.kill_switch_on` / `_off` | X6 |
| `admin_set_withdrawals_paused` | admin | `p_paused`, `p_reason` | state | `wallet.withdrawals_pause` / `_resume` | X6 |
| `admin_run_wallet_invariants` | admin | — | checks | `wallet.invariants_run` | X6 |
| `admin_list_blocked_releases` | admin | `p_cursor` | rows | — | X6 |
| `admin_retry_release` / `admin_refund_blocked_release` | admin | `p_hold_id`, `p_reason`, `p_client_request_id` | hold | `wallet.release_retry` / `wallet.blocked_refund` | X6 |
| `admin_wallet_adjustment` / `admin_approve_wallet_adjustment` | admin + step-up; approval by a **different** admin above `wallet.adjust_second_approval_minor` (US$20) | `p_user_id`, `p_amount_minor` (signed), `p_counter` (`platform_suspense` · `platform_writeoff`), `p_reason`, `p_client_request_id` / `p_adjustment_id`, `p_reason` | journal or pending adjustment | `wallet.adjust` / `wallet.adjust_approve` | X6 |
| `admin_ledger_user` / `admin_ledger_booking` / `admin_ledger_journal` | admin | id, `p_cursor` | read-only DTOs | `ledger.view` | X6 |

**Console-specific error codes** (same format as 03 §1.3):
| Code | HTTP | Meaning |
|---|---|---|
| `mfa_required` | 403 | Staff JWT is `aal1` while MFA is required |
| `reason_required` | 400 | Reason missing or outside 10–500 characters |
| `version_conflict` | 409 | `expected_version` / `expected_updated_at` is stale |
| `self_action_forbidden` | 403 | §5.3 |
| `involved_party` | 403 | §5.3 |
| `target_not_active` | 409 | §5.3 |
| `last_admin` | 409 | §5.3 |
| `already_has_role` | 409 | Grant of a role already held |
| `conversation_not_attached` | 409 | The report has no conversation |
| `last_active_campus`, `campus_in_use`, `gate_too_far` (`single_campus_v1` removed by the campus update, AC-14) | 409 / 400 | §9.7 |
| `past_date`, `duplicate_holiday` | 409 | §9.8 |
| `setting_not_editable` | 403 | Read-only key, or a key with its own RPC (`wallet.enabled`) |
| `non_production_only` | 409 | Demo timing profile in production |
| `required_112` | 400 | §9.10 |
| `stale_price` | 409 | §9.12 |

Reused from 03: `invalid_input` (with `detail.rule` ∈ `min_length`, `max`, `min`, `legal_max`, `rounding_step`, `key_missing`, `full_cost_missing`, `pricing_off`, …), `forbidden`, `not_found`, `invalid_state`, `rate_limited`, `account_inactive`, `idempotency_key_reused`. Reused from 04: `fuel_price_invalid` (a hard check failed).

---

## 11. Settings registry contract

- `03-domain-logic.md` §1.6 stores each tunable as an `app_settings` row (`key, value jsonb, version, updated_by, updated_at, reason`). The console needs **five more columns per key** (New names): `value_schema jsonb`, `editable boolean`, `group text`, `phase text` (the build tag) and `description_key text` (an i18n key).
- `value_schema` is a small JSON subset, validated server-side by `private.validate_setting(key, value)` and turned into zod by the console:
```json
{ "type": "integer", "unit": "minutes", "min": 0, "max": 1440, "step": 5 }
{ "type": "number",  "min": 0, "max": 1, "step": 0.05 }
{ "type": "boolean" }
{ "type": "enum", "values": ["standard", "demo"] }
{ "type": "string", "format": "email", "maxLength": 254 }
{ "type": "list", "item": "time_window_factor", "maxItems": 8 }      // named item shapes: time_window_factor, emergency_number, money_minor
```
- Named item shapes are defined once in `packages/schemas` **and** in `private.validate_setting`; a shared fixture file (`packages/schemas/fixtures/settings-bounds.json`) of valid and invalid values runs in both Vitest and pgTAP, so the two validators cannot drift. *As built Wed 23 Dec 2026 (B45):* the database side is the integration test `tools/db/settings-bounds.int.test.ts` (the pgTAP runner cannot read the file); the fixtures cover well-formed `value_schema`s; the per-key rules of `private.check_setting_rules` and the int4 limit are the server's alone.
- `admin_update_settings` applies all changes of one save in one transaction (one version per key, one audit row per key, one shared reason), after `private.validate_setting` and the cross-key checks (for example `late.grace_s < late.full_refund_after_s`, presets ≤ max balance).
- Keys with side effects have their own RPC and are `editable = false` for the generic RPC: `wallet.enabled`, `wallet.withdrawals_paused`, `features.pricing` when `full_cost_usd_per_km` is empty (checked), `profile` in production (checked).
- The mobile app reads only the keys it needs through the settings view the data-model section defines; staff-only keys (`moderation.*`, `traffic.*`) are not in it.

---

## 12. Staff notifications

Delivered through `private.emit` (03 §1.7) to the staff member's in-app inbox and, with a generic lock-screen text ("CoUSJ staff: an item needs review"), as a push to their phone. No e-mail in v1.

| Event type | Recipients | Trigger | Tag |
|---|---|---|---|
| `staff.report_new` | moderators and admins, not involved | a report is filed | Core |
| `staff.report_escalated` | admins | escalation | Core |
| `staff.contest_new` | moderators and admins, not involved | a dispute opens (money held: admins only) | Core |
| `staff.admin_granted` | every other admin | a new admin | Core |
| `staff.fuel_price_pending` | admins | a feed row enters `pending` | X3 |
| `staff.release_blocked` | admins | a hold enters `release_blocked` | X6 |
| `staff.wallet_invariants_red` | admins | the daily invariants job fails | X6 |
| `staff.core_invariants_red` | admins | the nightly `core-invariants` job finds drift (one alert per kind: `seat_counter`, `booking_without_stop`, `booking_on_ended_trip`, `live_session_past_expiry` (a session open more than five minutes past its `expires_at`, B38a part 3); `ctx` holds the check and the row count only) *(added Thu 17 Dec 2026, B47; decisions log)* | Core |

- Deduplication key per item (for example `staff.report_new:<report_id>`); at most one push per staff member per 10 minutes per event type (digest text "3 items need review") [I].
- *As built Wed 23 Dec 2026 (B40):* `staff.report_new` comes from an insert trigger on `reports`; a report about a staff member goes to the admins only (§5.3); the push limit is one per fixed ten-minute window, with the generic staff text and no digest count.
- A staff member cannot mute these in v1 (per-type notification settings are X7 and cover them then).
- *Amended Wed 23 Dec 2026 (B41 staff-alert gap):* a member block does not silence them either: `private.emit` skips a recipient who blocked the actor for every event except `staff.*`, so an admin who blocked the member who filed a report, opened a dispute or granted a role still gets the alert, in the inbox and as a push. The actor still never gets an alert about their own action.

---

## 13. Tests and acceptance

Tests are written first in each step (APP-CONCEPT workflow). Every step keeps the whole regression suite green.

### 13.1 pgTAP (database, `supabase/tests/admin/`)
- **Role matrix, generated from `security/rls-matrix.yaml` rows for the console:** for every `admin_*` RPC, call it as anon (→ not executable), as a member (→ `forbidden`), as a suspended moderator (→ `forbidden`, because `private.has_staff_role` requires good standing), as a moderator with `aal1` (→ `mfa_required`), as a moderator (→ allowed or `forbidden` per §5.1), as an admin (→ allowed).
- **Template checks:** every `public.admin_*` function is `security definer`, has `search_path = ''`, is not executable by `anon` (extends 03 T-SEC-1..4).
- **Per write RPC:** reason rules, one audit row with the right action, state guards (`invalid_state`), idempotent replay, separation-of-duty errors.
- **No direct writes:** as the admin persona's JWT, `insert`/`update`/`delete` on every table fail.
- **Sanction effects:** the AC-8 cases (inside / outside the period, in-progress trip untouched, no reliability row).
- **Settings:** bounds fixtures shared with Vitest; snapshot semantics on bookings; `version_conflict`.
- **Money (X6):** kill switch returns every hold; split rounding; no `admin_*` function writes wallet tables directly.

### 13.2 Unit (Vitest + RTL, `apps/console/src/**/*.test.tsx`)
- `consoleAuthStorage` routes only `*-code-verifier` to `sessionStorage`.
- `ReasonDialog` enforces 10–500 characters and the typed confirmation.
- `VersionedSettingsForm` builds zod from each `value_schema` shape and shows the diff.
- `MoneyText`, `DateTime` (including the DST dates in 03 §1.5).
- Every page renders its empty, loading and error states.
- `ErrorMessage` has an i18n string for every error code in §10 and 03 §1.3.
- `edge_blocked` (added Wed 7 Oct 2026, ADD-SEC): a captured F5-style HTML block page (200 OK) and the test WAF's JSON 403 both render `edge_blocked` with the support ID, and the error event holds no body (08 PT-WAF-06).

### 13.3 End to end (Playwright against the built console behind Caddy)
Personas from the Keycloak realm export (auth section): member, moderator, second moderator, admin. TOTP codes are computed in the test from the secret shown on the enrolment screen (an `otpauth`-style helper) [I].
| Spec | Covers |
|---|---|
| `auth.spec` | §9.1 acceptance; storage assertions (R-5); idle timeout with a mocked clock |
| `moderation.spec` | §9.3 warn / suspend / ban / dismiss / escalate; XSS fixtures; coordinate scan |
| `contests.spec` | §9.4 no-show contest decided `void` and `uphold` |
| `users-staff.spec` | §9.5, §9.6 |
| `config.spec` | §9.7, §9.8, §9.9, §9.10 |
| `audit.spec` | §9.11 catalogue coverage |
| `vehicles.spec` (X1), `pricing.spec` (X3), `stats.spec` (X3/X7) | §9.12–§9.14 |
| `wallet.spec` (X6) | §9.15–§9.17, including PLAN S10-€ and S13 |

Every spec: listens to `securitypolicyviolation` and fails on any event; runs axe on each page (0 serious or critical); runs in Chromium, Firefox and WebKit.

### 13.4 Security checks
| Check | Tool | Pass |
|---|---|---|
| Headers and nonce | `console-headers` job (§7.3) | every header present; nonce per request; header nonce = meta nonce |
| No secrets in the bundle | grep of `dist/**` for `service_role`, a secret key (`sb_secret_` followed by at least 8 characters of `[A-Za-z0-9_-]`; the bare prefix is supabase-js's own key-type test; the student's answer of Tue 15 Dec 2026, B18b), `eyJhbGci`, and every JWT-shaped string: a base64url segment, a dot, a base64url segment that may be empty (a compact JWE with `alg` `dir`, a detached-payload JWS) and a dot (the signature may be empty), whose first segment decodes to a JSON object with at least one member, whitespace around it allowed; the header may end a longer base64url run (`apikey-<jwt>`) and is looked for in the run's last 1,024 characters (768 bytes), in linear time; a longer header and one in the standard base64 alphabet are found only when they start with `alg` (the literal), and a token split across strings is out of scope (`apps/console/scripts/check-dist.mjs`; amended Thu 12 Nov 2026, the security cross-check of B18: was the `eyJhbGci` literal only, which R-1 contradicted; made exact by that cross-check's review round 1; the empty second segment and the stated limits added by its review round 2, Thu 13 Nov 2026) | 0 hits |
| No banned APIs | Semgrep: `dangerouslySetInnerHTML`, `innerHTML`, `localStorage`, `indexedDB`, `document.cookie`, `.insert(`/`.update(`/`.delete(`/`.upsert(` on `supabase.from` in `apps/console` | 0 findings |
| XSS | payload fixtures in seed names, report text, messages, notes | rendered inert |
| DAST | ZAP baseline against the staging console (weekly from B50, and before every gate and release tag; 09 §5.4 `zap`; amended Wed 7 Oct 2026, ADD-SEC-RECON: was nightly) | 0 High/Medium |
| TLS | testssl against the staging console host | grade A (research 05) |
| BFLA | PT-BFLA-01..03 (research 05 §9) scripted against staging | denied |

### 13.5 Done-when for every console step
- [ ] Tests written first and green; the full regression suite green (pgTAP, unit, E2E app and console).
- [ ] Three browsers and two viewport sizes pass; axe clean; 0 CSP violations.
- [ ] Security review of the diff (`/security-review`) for any change in §4–§6 or an RPC.
- [ ] Docs updated: user guide moderator chapter (screens and procedures), security dossier (roles, MFA, headers, audit), deployment guide (hosting, bootstrap, `app.staff_mfa_required`), runbooks (`RB-MFA-RESET`, kill switch).
- [ ] Screenshots and clips use fictitious data only, and the personas they show are students (S0-18; the seed itself keeps students, teachers and PSG).

---

## 14. Build steps (one PR each, in this order)

Each step starts only when its dependency (another section's step) has merged.

| Step | Content | Depends on | Tag |
|---|---|---|---|
| **CON-1 Scaffold and hosting** | `apps/console` with Vite, React, shadcn/ui, tokens, shell, shared components (§8.2 except settings form), `VITE_*` config and `get_public_config()`, the console site block in 01's Caddyfile template, nonce pipeline, GlitchTip wiring, `console-*` CI jobs, the console part of 01's `deploy-staging` | CI and staging foundations (P1, section 01) | P1 |
| **CON-2 Sign-in and MFA** | §4 in full, `admin_whoami`, `admin_session_start`, `private.require_staff`, `/no-access`, idle and absolute timeouts; spike S-CON-1 (MFA after OIDC sign-in) | Sign-in step, `user_roles` (P1) | P1 |
| **CON-3 Audit log** | `admin_list_audit`, `admin_entity_audit`, `AuditTrail`, the audit catalogue test (§17) | `audit_log` (P1) | P1 |
| **CON-4 Reports and moderation** | §9.3, sanctions and their effects, staff notifications for reports | Report and block step (Core) | Core |
| **CON-5 Users and staff** | §9.5, §9.6, bootstrap script | CON-4 | Core |
| **CON-6 Contests** | §9.4 Core kinds (the `late_arrival` kind ships in CON-8, S0-58) | Recording cancellations and no-shows (Core) | Core |
| **CON-7 Campuses, places, calendar** | §9.7, §9.8 (the `holidays` seed comes with the recurrence step if it has not landed yet) | Publish and repeating trips (Core) | Core |
| **CON-8 Rules and app settings** | §9.9, §9.10 Core groups, §11 registry columns and `admin_update_settings`; since S0-58 (Thu 8 Oct 2026; BUILD-STEPS B45, was B66) also the late-arrival contests on C04 (§9.4), the campus geofence on C07 (§9.7), the late-arrival and arrival rule groups on C09, the live-location switch and the demo timing profile on C10 | CON-3; the settings table (03); core B38c for the late-arrival parts | Core |
| **CON-9 Overview** | §9.2 Core tiles | CON-4, CON-6 | Core |
| **Core gate** | the console part of the Phase 3 quality gate: ZAP, BFLA scripts, E2E, UG moderator chapter | all above | Core gate |
| **CON-X1** | photo removal, photos in evidence, vehicle block on the user page | X1 | X1 |
| **CON-X2** | traffic settings (C10) and the quota tile (C02) only (amended Thu 8 Oct 2026, S0-58: the rest moved to CON-8) | X2, the traffic provider (BUILD-STEPS B66) | X2 |
| **CON-X3a Cost sharing and vehicle review** | §9.12, §9.13 (AC-13) | X3 pricing backend | X3 |
| **CON-X3b Stats with Impact USJ** | §9.14 Impact block, Overview X3 tiles | `impact_totals` | X3 |
| **CON-X4** | ratings on the user page, rating-sourced reports | X4 | X4 |
| **CON-X5** | emergency numbers settings, Urgence-sourced reports | X5 | X5 |
| **CON-X6a Wallet overview and limits** | §9.15, X6 rule groups, Overview X6 tiles, « MODE TEST » banner | X6 ledger, holds, kill switch | X6 |
| **CON-X6b Disputes and blocked releases** | §9.16, money actions on §9.4 | CON-X6a | X6 |
| **CON-X6c Ledger explorer** | §9.17 | CON-X6a | X6 |
| **CON-X7** | §9.14 operational metrics, named landmarks, comfort feature flags, group-chat evidence | X7 | X7 |

---

## 15. Not in v1 (said plainly, so nobody builds it by accident)
- Map preview or picker, CSV export, charts, emission-factor editing (later version "admin console extras", APP-CONCEPT §5; PLAN L3). Per-campus breakdowns were on this list until the campus update of 2 Oct 2026; they are now in v1 (§9.2, §9.14).
- Campus ↔ campus trips and free destinations (never in v1, S0-30): the console has no setting for them.
- French and Arabic console, dark mode (later versions).
- Post-release reversals and the reconciliation page (research 10 lists them as go-live items with a real partner). Adjustments exist with a second approval (AC-11).
- A separate finance role, a two-person rule for bans or money (see Open questions).
- Staff e-mail notifications; staff notification muting (X7 covers it).
- Announcements or mass messages to members.
- Self-service MFA reset; Trusted Types; a CSP reporting endpoint.
- Browsing chats, blocks, trip histories or member locations (never, by design).

---

## 16. Traps (read before coding)
| Trap | What to do |
|---|---|
| Radix Dialog and Select inject a `<style>` element at runtime; `scroll-area` needs inline styles [V] | Nonce pipeline (§6.2); do not use `scroll-area`; the E2E suite fails on any CSP violation |
| The Vite dev server needs inline styles, so a CSP bug is invisible in `vite dev` | Test the CSP only against the Caddy-served build |
| The PKCE verifier kept in memory is lost at the IdP redirect | Only the `*-code-verifier` key goes to `sessionStorage` (§4.3) |
| Supabase grants `EXECUTE` on new `public` functions to `anon` by default [I, 03 §1.1] | Every migration revokes; the template test catches misses |
| `SECURITY DEFINER` without `set search_path = ''` | Template test (03 T-SEC) |
| A role check that reads the JWT would survive a revocation until the token expires | `private.has_role` reads `user_roles` live |
| `aal` stays `aal2` in an old JWT after a factor is removed [V: "MFA disabled (stale JWT)"] | Acceptable for ≤ 1 h token life; the reset runbook also signs the user out (delete their sessions) |
| Putting the search term in `?q=` leaks it to history and logs | Search state in component state only (R-5) |
| React Query keeps PII in memory after sign-out | `queryClient.clear()` on every sign-out path |
| Lebanon DST and pg_cron in GMT (03 §1.5) | `DateTime` only; all windows are Asia/Beirut local times converted server-side |
| Shared settings bounds drifting between zod and SQL | Shared fixtures run in both (§11) |
| `bigint` amounts: PostgREST returns them as JSON numbers | Safe below 2^53; amounts here are ≤ 1,000,000 minor units |

---

## 17. Audit action codes emitted by the console
`console.access_denied`, `console.session_start`, `audit.view`, `report.view`, `report.assign`, `report.conversation_view`, `report.dismiss`, `report.escalate`, `report.reopen`, `moderation.warn`, `moderation.suspend`, `moderation.ban`, `moderation.lift`, `moderation.remove_message`, `trip.security_cancel`, `content.remove`, `dispute.view`, `dispute.resolve`, `user.search`, `user.view`, `search_flag.view`, `role.grant`, `role.revoke`, `role.bootstrap`, `mfa.reset` (runbook), `campus.create`, `campus.update`, `place.create`, `place.update`, `place.activate`, `place.deactivate`, `calendar.create`, `calendar.update`, `calendar.delete`, `calendar.cancel_day`, `settings.update`, `faculty.upsert`, `legal_document.publish`, `fuel_price.approve`, `fuel_price.reject`, `fuel_price.enter`, `pricing.fuel_auto_approved` (*B69, Thu 24 Dec 2026: written by the system, as is `fuel_price.reject` for a refused table; S0-139*), `electricity_price.set`, `fx_rate.set`, `fx_rate.approve`, `fx_rate.reject`, `pricing.update`, `vehicle_review.approve`, `vehicle_review.downgrade`, `vehicle_review.reject`, `wallet.kill_switch_on`, `wallet.kill_switch_off`, `wallet.withdrawals_pause`, `wallet.withdrawals_resume`, `wallet.invariants_run`, `wallet.release_retry`, `wallet.blocked_refund`, `wallet.adjust`, `wallet.adjust_approve`, `ledger.view`.

---

## 18. Sources
| Claim | Tag | Source |
|---|---|---|
| MFA levels in the JWT `aal` claim; restrictive RLS example `(select auth.jwt()->>'aal') = 'aal2'`; `amr` lists `oauth` | [V] | https://supabase.com/docs/guides/auth/auth-mfa |
| TOTP `enroll` returns an SVG QR code for an `<img>` data URL; `currentLevel`/`nextLevel` meanings incl. "stale JWT"; TOTP free and on by default | [V] | https://supabase.com/docs/guides/auth/auth-mfa/totp |
| Self-host TOTP flags `GOTRUE_MFA_TOTP_ENROLL_ENABLED` / `GOTRUE_MFA_TOTP_VERIFY_ENABLED` | [V] (secondary summary of the official page) | https://supabase.com/docs/guides/self-hosting/self-hosted-phone-mfa |
| MFA after an OAuth/OIDC sign-in | [U] | spike S-CON-1 |
| PKCE code verifier stored under `{storageKey}-code-verifier`; custom storage adapters | [V] (secondary) | https://supabase.com/docs/guides/auth/sessions/pkce-flow ; https://deepwiki.com/supabase/supabase-js/3.3-pkce-flow |
| Radix Dialog injects a `<style>` through react-remove-scroll, breaking strict CSP on static sites | [V] | https://github.com/radix-ui/primitives/issues/3063 |
| shadcn/ui components that need `'unsafe-inline'` styles (scroll-area); nonce requests | [V] (secondary) | https://github.com/shadcn-ui/ui/issues/4461 ; https://github.com/shadcn-ui/ui/discussions/4901 |
| react-style-singleton takes its nonce from `get-nonce` `setNonce()` | [V] (secondary, a project PR) | https://github.com/ginutgeorge-Aus/parishcrm/pull/29 |
| Vite `html.cspNonce` adds nonces to generated tags and a nonce meta tag; Vite 8.3.1 current | [V] | https://vite.dev/config/shared-options |
| Caddy templates `placeholder` function | [V] | https://pkg.go.dev/github.com/caddyserver/caddy/v2/modules/caddyhttp/templates |
| Caddy `{http.request.uuid}` placeholder | [V] (commit) | https://github.com/caddyserver/caddy/commit/180ae0cc4843ecc3c7ddcb6e978ebfd474ed07f9 |
| Caddyfile environment variables `{$VAR}` | [V] | https://caddyserver.com/docs/caddyfile/concepts |
| React 19.3 released 9 Sep 2026 | [V] | https://react.dev/blog/2026/09/09/react-19-3 |
| shadcn/ui Vite install (`shadcn@latest init -t vite`) | [V] | https://ui.shadcn.com/docs/installation/vite |
| Conditional Access needs Entra ID P1 per covered user; security defaults otherwise | [V] (Microsoft Learn Q&A and overview) | https://learn.microsoft.com/en-us/entra/identity/conditional-access/overview ; https://learn.microsoft.com/en-us/answers/questions/5524589/microsoft-licensing-requirement-for-conditional-ac |
| Keycloak "Condition – user role" conditional OTP | [V] (secondary) | https://www.golinuxcloud.com/keycloak-custom-authentication-flow/ |
| CSP baseline, headers, audit, role split, BFLA tests, AC-13 moderator abuse | research | `research/05-security-privacy.md` §5, §6, §7.4 |
| Fuel pipeline, hard/soft checks, console fuel page, vehicle review, factors, EV tariff | research | `research/11-pricing-data.md` §1.6, §2.3, §2.6, §2.7 |
| Ledger, hold states, invariants, limits layers, kill switch | research | `research/10-wallet.md` §4.3–§4.7 |
| Dispute view (no coordinates), settlement windows, demo profile | research | `research/12-arrival-detection.md` §2.1, §2.4 |
| Emergency numbers and sources | research | `research/09-live-location-safety.md` §7.1 |
| Console tasks W8.1, W8.2, W9.1, PRC-3, PAY-12, PAY-13, scenes S10, S10-€, S13 | plan | `PLAN.md` |

---

## 19. Requests to other sections (found while aligning on 27 Sep)

> **Settled by the integration pass (27 Sep 2026):** RQ-1 `admin_*` everywhere (02 has no `staff_*` RPC; 03's `mod_*` names became this file's); RQ-2 02 DM-5 already names `admin_search_users` as the audited exception; RQ-3 02 DM-9 has no staff branch on any table; RQ-4 02's helper is `private.has_role(uid, role)` (this file now uses it); RQ-5 03 now uses `admin_update_settings` and 02 holds the registry columns (`setting_group`, not `group`); RQ-6 and RQ-7 are applied in 01; RQ-8 02 keeps `remove_content` (with `content_kind`) and `security_cancel`; adjustments exist (AC-11); RQ-9 `banned_subjects.subject_hash` (02); RQ-10 `impact_totals` (02/04) and `private.seat_price` with a draft body for the preview. The table below is the record.
| # | Section | Request | Why |
|---|---|---|---|
| RQ-1 | 02 §1.3, 01, 03, 04 | **One prefix for console RPCs.** 02 says `public.staff_*`; 01, 03 and 04 use `admin_*` (`admin_update_setting`, `admin_enter_fuel_price`). This file uses `admin_*` (the majority); rename in one pass if 02's prefix wins | Avoid two names for one grant rule |
| RQ-2 | 02 DM-5 | Add the exception "except the audited staff search `admin_search_users` (06 §9.5)" to "there is no RPC that lists or searches people" | The users page needs a limited look-up |
| RQ-3 | 02 table catalogue | Drop the direct staff `SELECT` branches on tables that hold member pins or stop points (`trip_stops`, `passenger_requests`, `ride_requests`, and the pin columns of `trips`). Column grants apply to every `authenticated` user (02 §1.3), so a staff JWT could otherwise read member coordinates through PostgREST even though the console never shows them (R-8) | Moderators never need a member's pin; the console reads through RPC DTOs |
| RQ-4 | 03 §1.2, 02 §5.1 | One role helper name: 03 writes `private.has_role(uid, role)`, 02 defines `private.has_staff_role(role)`. This file uses 02's | Consistency |
| RQ-5 | 03 §1.6 | Add the batch `admin_update_settings` (atomic, cross-key checks) next to `admin_update_setting`, and the registry columns of §11 | Forms save several related keys at once |
| RQ-6 | 01 §7.2 | ~~Console CSP: remove `wss://api.<domain>` (the console uses no Realtime) and add the style nonce and `img-src data:` of §6.2~~ **Closed Wed 7 Oct 2026 (ADD-SEC-RECON):** 01 §7.2 never listed `wss://` and now points to §6.2, which owns the console CSP (style nonce and `img-src data:` included); 08 §16.3 copies §6.2. Nothing left to change | AC-4, AC-6 |
| RQ-7 | 01 §5.4.5 (`deploy.sh`) | Also run `ALTER DATABASE postgres SET app.staff_mfa_required = 'on'` (production may set `off` only after STI confirms IdP MFA) | §4.5 |
| RQ-8 | 02 enums | `moderation_action_kind` gains `remove_photo` (X1) and `security_cancel`; `wallet_journal_kind.admin_adjust` is never created by the console in v1 (AC-11) | §9.3, §9.17 |
| RQ-9 | Auth / 02 | A ban must survive account deletion: keep a pseudonymous hash of the IdP subject (`tid` + `oid`) on the ban row and refuse it in the before-user-created hook | §9.3 |
| RQ-10 | 04 | Name the Impact USJ aggregate (`impact_totals(from, to)` here) and let the price function accept a draft `pricing_settings` body for `admin_preview_seat_share` | §9.12, §9.14 |

**Requests from the campus update (Fri 2 Oct 2026), appended:**
| # | Section | Request | Why |
|---|---|---|---|
| RQ-11 | 02 §6.2.1, 04 §5 | (a) `campuses.location` is "the reference point (main gate)", but none of the 9 seeded points is a gate (research `campuses.md` §1): rename the note to "reference point" and keep gates in `places`. (b) `campuses.geofence` is NOT NULL while 04 plans a 300 m circle when it is null: settle one rule (this file's default: keep NOT NULL and store the fallback circle as a polygon, OQ-C8). (c) Drop the purpose line "v1 refuses a second active campus, section 06 AC-14" and seed all 9 campuses active | §9.7, AC-14, AC-19 |
| RQ-12 | 02 §6.2.2 | `places.district` allows `Beirut`, `Metn`, `Kesrouan`, `Baabda`, `Other`; campuses in Koura, Saida and Zahlé put every gate and nearby place in `Other`. Widen the list (or make it the governorate) | §9.7 places |
| RQ-13 | 02, 03, 05 (the report-creation RPC) | The evidence snapshot's `target` drops `badge` and keeps `faculty` nullable (S0-19, S0-20), as in §9.3 | AC-20 |
| RQ-14 | 04 | Let `impact_totals` take an optional campus (`impact_totals(from, to, campus_id)`) so Stats can show Impact USJ per campus | §9.14 |
| RQ-15 | 02 DQ-7, 03 OQ-12, 09 and `BUILD-STEPS.md` B44 | **One campus-closing rule** (aligned 2 Oct 2026): closing a campus refuses with `campus_in_use` while it has future trip occurrences, active series or open passenger pins (AC-19, §9.7). Change 02 DQ-7's default ("trips already materialised and open pins run to their end") to this rule; close 03 OQ-12 as answered (06 covers trips, series and pins, not future trips only); make the B44 done-when cite 06 §9.7 instead of DQ-7 | AC-19, §9.7 |

> **Settled by 02 (Fri 2 Oct 2026, appended; the rows above stay as written):** RQ-11 (a) done: 02 §6.2.1 calls `location` "the reference point" and keeps gates in `places`. RQ-11 (b) settled the other way from this file's first default: 02 §6.2.1 makes `geofence` **nullable** (null = 04's 300 m circle), and §9.7 now saves null for "Use a circle" (OQ-C8). RQ-11 (c) done: 02 seeds all 9 campuses active with no one-campus limit (02 §14.1). RQ-12 done: 02 §6.2.2 adds `Koura`, `Tripoli`, `Saida` and `Zahle` to `places.district`. RQ-15 is open with the owners of 02, 03, 09 and `BUILD-STEPS.md`.

---

## Open questions

Only items we cannot decide ourselves; each has the default we build on.

| # | Question (for USJ / STI) | Default if unanswered |
|---|---|---|
| OQ-C1 | Which USJ office moderates reports in production, and what first-action time is expected (Apple guideline 1.2 asks for "timely" responses)? Is there a harassment procedure to link to? (existing Q-C6) | STI names the moderators at handover; first-action target 48 h, contest target 5 working days (`moderation.*` settings); the UG links to the USJ contact given in `support.contact_email` |
| OQ-C2 | Does USJ enforce MFA at Entra for staff (Conditional Access, which needs Entra ID P1 for covered users, or security defaults)? | App-level TOTP stays required (`app.staff_mfa_required = on`); STI may turn it off after confirming IdP MFA in writing |
| OQ-C3 | Must the production console be reachable only from USJ networks or VPN? | Reachable from the internet behind SSO + MFA; an IP allow-list block is documented in the deployment guide, off by default |
| OQ-C4 | How long must reports, evidence snapshots and the audit log be kept? (USJ discipline policy, research 05 §4) | Reports and evidence: 12 months after closure; audit log: 12 months |
| OQ-C5 | Which USJ address should sanctioned members write to for an appeal? | Staging: the fictitious `support@demo.usj.test`; production: STI sets `support.contact_email` before go-live (empty is refused in production) |
| OQ-C6 | Does STI want wallet decisions (disputes, kill switch) limited to a separate finance role, or a two-person rule? | No: the `admin` role decides alone, every action audited with a reason |
| OQ-C7 | Is the member role (student / teacher / PSG, 02 `profiles.badge`, from the USJ sign-in) kept at all once no screen shows it (S0-19)? (the student / USJ) | Kept, for console statistics only: aggregates on Stats (§9.14) through `admin_stats()`, never on one member's page (not the member detail, §9.5) and never to members. **Choice of 2 Oct 2026** (alignment with 02 §6.1.1 and 08 OQ-S12; index OQ-ST-16): per-person display is dropped rather than asking 02 for a staff read path; the first default also showed the role on the member detail. If the role is dropped, the Stats role breakdown goes and nothing else changes. **Settled Fri 2 Oct 2026 (S0-37):** the student keeps the role, stored for console totals only: Stats aggregates through `admin_stats()` (§9.14), never per member (not the member detail, `UserChip`, a report or any DTO) and never to members; the default above stands |
| OQ-C8 | 02 has `campuses.geofence` NOT NULL; 04 plans a 300 m circle when it is null. Which rule wins? (owners of 02 and 04) | Keep NOT NULL; where OSM has no outline (CFDSS, CLN, CZB-TAA; CZB a building only) the console stores a 300 m circle around the reference point as the polygon (research Q9 default: OSM outline + 50 m, else a 300 m circle). **Settled by 02 (2 Oct 2026, appended):** 02 §6.2.1 makes `geofence` nullable; null = 04's 300 m circle, so "Use a circle" in C07 saves null and no circle polygon is stored (a stored circle would also get the 50 m buffer, which 04 N14 forbids). The default above is withdrawn |
| OQ-C9 | Which gate is the drop-off and pick-up point at each campus (no-stopping zones, car parks open to carpools)? (USJ, research Q1) | No gate seeded; trips end at the reference point; the CLS gate mapped in OSM is a hint only |
| OQ-C10 | Should every campus be active at launch, and are the seeded points right (CZB-TAA is a low-confidence proxy; CZB Hazerta building vs the Live-map pin in town; CLN from the Live map)? (USJ, research Q2, Q4, Q7, Q8) | All 9 rows active (S0-30); closing one is a C07 edit; the CZB-TAA point is replaced in C07 before launch |
| OQ-C11 | Does lifting a suspension or a ban (`admin_lift_sanction`) bring back the earned "Verified" mark, for example when the sanction was a mistake? (the student; 03 owns the rule) | No: a lift ends the restriction but does not erase the `suspend` or `ban` row (02, append-only), so the mark comes back with the member's next clean completed trip, as S0-35 is written. If the student wants a lift to restore it, 03's rule skips a sanction that a `lift` row points to, and §9.5 shows "Removed by … (lifted)". The same question as 03 OQ-14, which owns it (same default; index OQ-ST-18). **Withdrawn Fri 2 Oct 2026 (S0-38):** the mark is a milestone kept for good and no sanction removes it, so a lift has nothing to restore and §9.5 never shows "Removed by …"; 03 OQ-14 and index OQ-ST-18 fall away the same way |

## New names proposed

| Name | Kind | Purpose |
|---|---|---|
| `app_settings.value_schema`, `.editable`, `.setting_group` (02; `group` is reserved), `.phase`, `.description_key` | columns | §11 registry |
| Settings keys `moderation.first_action_target_h`, `moderation.contest_target_h`, `support.contact_email`, `urgence.numbers`, `wallet.adjust_second_approval_minor` (08), `features.group_chat`, `wallet.withdrawals_paused` | `app_settings` keys | §9.9, §9.10, §9.15 (the other keys come from 03 §1.6 and 01 class C4) |
| `pricing_settings` fields: final names are section 02 §6.11.6 (`min_seat_minor`, `rw_factor_*`, `full_cost_usd_per_km`, `full_cost_source`, `frozen_fuel_price_id`) | columns | §9.12 |
| `reports.escalated_at`, `.assigned_to`, `.evidence jsonb`, `.conversation_id`, `.source`, `.closed_by`, `.closed_at`, `.resolution_reason` | columns | §9.3 |
| `moderation_actions.ends_at`, `.lifts_action_id`, `.user_message`, `.client_request_id` (02 names); `banned_subjects.subject_hash` (02); enum values `remove_content` (with `content_kind`), `security_cancel` | columns, enum values | §9.3, RQ-8, RQ-9 |
| `holidays` columns (02 §6.2.3: `local_date`, `name`, `campus_id`, `kind`, `confirmed`, `source_url`, `note`) | columns | §9.8 |
| `vehicles.review_reasons text[]`, `.reviewed_by`, `.reviewed_at` | columns | §9.13 |
| `electricity_prices` columns (02 §6.11.4: `period_month`, `tier`, `price_lbp_per_kwh`, `source_url`, `decided_by`, `reason`) | columns | §9.12 |
| `private.require_staff(min_role)`, `private.require_reason(text)`, `private.assert_not_involved(actor, entity, id)`, `private.validate_setting(key, value)`, `private.report_dto(id, actor)` | functions | §5.2, §11 |
| Every `admin_*` RPC in §10 (including `admin_whoami`, `admin_update_settings`, `admin_upsert_holiday`, `admin_remove_message`, `admin_resolve_dispute`, `admin_set_fx_rate`, `admin_set_withdrawals_paused`, `admin_wallet_adjustment`) | functions | §10 |
| `app.staff_mfa_required` (default on when unset) | database setting (GUC) | §4.5, RQ-7 |
| Staff notification types `staff.report_new`, `staff.report_escalated`, `staff.contest_new`, `staff.admin_granted`, `staff.fuel_price_pending`, `staff.release_blocked`, `staff.wallet_invariants_red`, `staff.core_invariants_red`; member types (section 03 §3.20 catalogue names) `report.closed`, `moderation.warned`, `moderation.suspended`, `moderation.banned`, `moderation.lifted`, `content.removed` (also for a removed message), `contest.resolved`, `trip.security_cancelled`, `vehicle.review_decided` | notification types | §9.3, §9.4, §12 |
| Audit action codes (§17) and the console error codes (§10) | codes | §5.6, §10 |
| `apps/console`, `packages/design-tokens`, `consoleAuthStorage`, `apps/console/scripts/inject-nonce.mjs`, `infra/scripts/bootstrap-admin.sh`, Caddy snippet `pii_free_log`, runbook `RB-MFA-RESET`, spike `S-CON-1` | code and ops artefacts | §3, §4, §5.7, §6.2 |
| `admin_list_campuses()`; the parameter `p_campus_id uuid null` on `admin_overview` and `admin_stats` (campus update, 2 Oct 2026) | function, parameters | §9.2, §9.7, §9.14 |
| `CampusFilter` (campus update, 2 Oct 2026) | console component | §8.2 |
| `admin_get_user` DTO keys `verified` (boolean, the same value members get) and the staff-only `verified_on` (the date, Asia/Beirut, on which the mark was earned, or null) (Verified as a milestone, S0-38, 2 Oct 2026; it replaces the identity rules' `verified_detail` with its `last_qualifying_trip_on`, `removed_by_kind` and `removed_on` keys); filled from 02's stored `profiles.verified_at` (02 §5.5 owns the name), the instant cut to a date, with no trip id | DTO fields | §9.5, §10 |
| (Removed by the campus update: the error `single_campus_v1` and the setting `campus.multi_enabled`, AC-14) | — | — |
| `VITE_IDP_END_SESSION_URLS` (JSON: `{ "keycloak": "<realm logout URL>", "azure": "https://login.microsoftonline.com/<tid>/oauth2/v2.0/logout" }`; added Wed 7 Oct 2026, ADD-AUTH) | build-time public variable (01 class C1), listed in `apps/console/.env.example` | §4.4 |
| `bootstrap-admin.sh --tid <tenant-id> --oid <object-id>` (replaces the `<usj-email>` argument; added Wed 7 Oct 2026, ADD-AUTH) | script arguments | §5.7 |
| `edge_blocked` (added Wed 7 Oct 2026, ADD-SEC; 05 §4.4 owns the code) | client error code, console side | §8.2 `ErrorMessage` |
