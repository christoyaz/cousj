# Brief coverage of the deck

> Checked Thu 24 Dec 2026 against `docs/concept/00-brief-verbatim.md` and `docs/concept/00-brief-addendum-2026-10-07.md`, first against main at `1ab1902d9`; the rows were revised Sun 27 Dec 2026 against `7718e5c9e`. "Built" means code and
> automated tests in this repository; the test files were read, not re-run. "Open" means not built or not proven, and
> the deck says so. Slides are numbered in the order of [deck.md](deck.md). Paths: `db/` is
> `supabase/tests/database/`, `app/` is `apps/mobile/src/features/`.

## Functions

| Brief item                        | Slide  | Proof                                                                                         | Open                                                                                                           |
| --------------------------------- | ------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Institutional sign-in             | 2, 9   | `tools/keycloak/gotrue.int.test.ts`, `supabase/tests/hooks/`                                  | Keycloak stands in; USJ sign-in never tried                                                                    |
| Publish, change, cancel a trip    | 2, 5   | `db/19-publish-trip`, `db/38-trip-edits`, `db/36-cancel`                                      | No app screen to move a published pin                                                                          |
| Search and view trips             | 2, 6   | `db/21-search-trips`, `db/20-trip-read`, `app/find/__tests__/`                                | No recorded phone run                                                                                          |
| Handle requests to join           | 2, 5   | `db/28-accept`, `db/29-decline`, `app/requests/__tests__/`                                    | No recorded phone run                                                                                          |
| Driver and passenger messages     | 2, 5   | `db/36-send-message`, `app/chat/__tests__/`                                                   | No recorded phone run                                                                                          |
| Notifications                     | 2, 5   | `db/16-inbox`, `supabase/functions/notify-dispatch/dispatch.test.ts`                          | Push to a real phone                                                                                           |
| Suggested: profiles, verification | 7      | `db/32-profile`, `db/40-arrival` (Verified mark)                                              | Car details built, switched off; no photo screen                                                               |
| Suggested: ratings                | 7, 13  | `supabase/tests/database/84-ratings.test.sql`                                                 | Built, switched off; no recorded phone run                                                                     |
| Suggested: report and moderation  | 7      | `db/39-reports`, `db/40-block`, `db/55-sanctions`, `apps/console/src/pages/`                  | Chat term list is empty                                                                                        |
| Suggested: personal data          | 8      | `db/81-retention-chat`, `db/52-export-account`, `app/privacy/__tests__/ExportScreen.test.tsx` | Deletion web page written, not published; the deletion screen not seen on a phone; legal texts are demo drafts |
| Suggested: CO2 and shared km      | 13, 14 | `supabase/tests/database/83-impact-summary.test.sql`, `ImpactScreen.test.tsx`                 | Partly built, switched off                                                                                     |
| Suggested: recurring trips        | 4      | `db/55-publish-repeat`, `db/48-materialise-series`                                            | Weekly seats not yet tried on a phone                                                                          |
| Suggested: multi-campus           | 4, 10  | `tools/checks/campus-seed.test.ts`, `db/78-admin-upsert-campus`                               | Trips between two campuses are out of scope                                                                    |

## Constraints and level

| Brief item                             | Slide  | Proof                                                              | Open                                                                                                                                             |
| -------------------------------------- | ------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Working, demonstrable prototype        | 5, 15  | the tests above                                                    | No timed end-to-end demo on devices yet                                                                                                          |
| Architecture ready to scale and deploy | 10     | `docs/td/02-architecture.md`, `infra/compose/`                     | Local load runs and small read tests on staging (20 members); capacity not proven; no production                                                 |
| Android and iOS                        | 10, 13 | `android-e2e.yml` run 52112021596; issue 74 (iOS simulator)        | Emulator: all core-tagged flows passed in one run (27 Dec); no recorded phone run; iOS simulator: the four signed-in flows each passed, no video |
| USJ community only                     | 9      | `supabase/tests/hooks/05-hook-before-user-created.test.sql`        | Not tried with USJ's directory                                                                                                                   |
| Free or open-source parts              | 11     | `tools/checks/licences.ts` (in `pr-checks`), `LICENSE`             | none                                                                                                                                             |
| Paid services avoided or justified     | 11     | `docs/adr/0014-push-notifications.md`, ADR 0017 (trial, $0 billed) | Production hosting is USJ's choice; iOS needs an Apple team                                                                                      |
| Full source code given to USJ          | 11     | `LICENSE` (Apache-2.0), this repository                            | none                                                                                                                                             |

## Security and data protection

| Brief item                               | Slide | Proof                                                                                | Open                                                                                       |
| ---------------------------------------- | ----- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| USJ SSO required                         | 9, 13 | `tools/keycloak/gotrue.int.test.ts` (one sign-in method)                             | USJ SSO itself: stand-in only                                                              |
| Community only, rights by role           | 9     | hooks tests, `db/46-console-staff`, `db/81-end-sessions`, `security/rpc-matrix.yaml` | An access token already issued lives up to an hour; the functions refuse by account status |
| HTTPS/TLS                                | 9     | uptime-probe run 51488011341 and deploy-staging run 51973980493                      | No TLS grade scan; no production                                                           |
| Minimal personal data                    | 8     | `docs/data-inventory.yaml`, `security/inventory-check.ts`                            | Money actions and the newest audit row are kept                                            |
| Sensitive information protected          | 8, 9  | `supabase/tests/rls/`, `db/36-send-message`, `db/48-live-sessions`                   | No device inspection; no penetration test                                                  |
| Phone numbers not exposed                | 7     | `db/32-profile` (no phone column), `app/chat/__tests__/ConversationScreen.test.tsx`  | A member can still type a number in a chat (tip shown)                                     |
| Geolocation only with consent            | 8     | `db/19-publish-trip` (consent required), `tools/checks/native-guard.test.ts`         | Device permission prompts not evidenced                                                    |
| Fictitious data only                     | 1, 15 | `supabase/seed/`, `security/gitleaks.toml`                                           | none                                                                                       |
| Secure development (OWASP Top 10)        | 9     | `.github/workflows/pr-checks.yml`, `docs/sd/02-standards-and-levels.md`              | Some categories have named gaps; no external assessment                                    |
| Injection, XSS, access control, exposure | 9     | `tools/pentest/`, `tools/checks/console-site.test.ts`, `supabase/tests/rls/`         | Local stack, plus one rate-limit check on staging; `security/pt-coverage.yaml` lists gaps  |
| Description of the measures              | 12    | `docs/sd/`                                                                           | Draft                                                                                      |
| USJ security validation before release   | 9, 14 | `SECURITY.md`                                                                        | Not started: it is USJ's                                                                   |

## Deliverables

| Brief item                        | Slide | What exists                                                   | Open                                                            |
| --------------------------------- | ----- | ------------------------------------------------------------- | --------------------------------------------------------------- |
| Full source code                  | 11    | this repository                                               | No tagged release; release workflow written, never run          |
| Technical documentation           | 12    | `docs/td/`, `docs/sd/`, `docs/fs/`                            | Drafts; no checked or released PDF                              |
| Installation and deployment guide | 12    | `docs/ig/` (run from a fresh Linux clone, 23 Dec), `docs/dg/` | Drafts; not walked by another person; production never deployed |
| User guide                        | 12    | `docs/ug/` (members), `docs/ag/` (staff)                      | Drafts; member screenshots missing                              |
| Presentation and demonstration    | 15    | `deck.md`, `docs/presentation/demo-script.md`                 | Not approved or rehearsed; no export, no video                  |

## Addendum of 7 Oct and hand-over

| Brief item                                             | Slide | What exists                                                              | Open                                                                            |
| ------------------------------------------------------ | ----- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| PostgreSQL recommended                                 | 10    | `supabase/migrations/`                                                   | none                                                                            |
| Security tests, compatible with USJ's WAF and security | 9, 13 | `tools/pentest/`, a test WAF on a developer machine and a weekly CI lane | No WAF on a host; nothing tried against USJ's WAF                               |
| Administration and maintenance documentation           | 12    | `docs/td/`, `docs/dg/`                                                   | Drafts, to be re-verified; hand-over plan a draft with blank dates and contacts |
| Hand-over: 4 to 6 weeks of support, a session          | 12    | Promised on the slide                                                    | Hand-over plan and session material not finished                                |
