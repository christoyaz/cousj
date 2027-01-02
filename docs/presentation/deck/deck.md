# CoUSJ: speaker notes

> DRAFT for the student to review. Not approved, not rehearsed. Sources: 09 §9.2; `BUILD-STEPS.md` B55, B112. Written at: B55 and B112. Rewritten as speaker notes on Thu 31 Dec 2026, checked against `main` at `a7678e94d`. On Sat 2 Jan 2027 the limits slide moved to place 11.

These notes are what to say. The picture slides are made separately; **Slide** says what each one shows, **Say** is the spoken text, and **Source** is the test, run or dated record behind it. The source lines are not read aloud. Sources were read for this draft; tests named here were not re-run for it.

"Built" means code and automated tests in this repository. It does not mean a run on a phone. The Android runs named below used an emulator, and the iPhone runs used a simulator.

Format assumed until USJ says otherwise (AT-7): a 10-minute pitch, a 5-minute live demo, then questions. The times below add up to 10:00. Coverage of the brief: [brief-coverage.md](brief-coverage.md). It and [qa-bank.md](../qa-bank.md) were last checked in full on 27 Dec, with some rows and answers updated on 31 Dec (web and TLS scans, Android runs, push); where they differ from these notes, check the record named.

**Re-check before presenting** (these can change): slide 6 (accessibility and usability), slide 9 (security scans and server tests), slide 10 (phone, iPhone and load results), slide 11 (limits), slide 13 (documents), slide 15 (demo runs).

## 1 · CoUSJ (0:00, 20 s)

**Slide:** CoUSJ. Carpooling, for the USJ community only. A competition prototype.

**Say:** CoUSJ lets members of the USJ community share the trips they already drive to and from campus. Every person, trip and message you will see is invented.

**Source:** `docs/concept/APP-CONCEPT.md` §1; the fictitious-data line of `docs/concept/00-brief-verbatim.md`. Use USJ's logo only with USJ's written agreement (design 07 §2).

## 2 · What USJ asked for (0:20, 40 s)

**Slide:** the brief's six functions and what exists for each.

| The brief asks for                     | What exists                                          |
| -------------------------------------- | ---------------------------------------------------- |
| Institutional sign-in                  | Single sign-on, with a stand-in for USJ's account    |
| Publish, change, cancel a trip         | Yes; in the app a change covers time, seats and note |
| Search and view trips                  | "Where to?", ranked results, trip page               |
| Handle requests to join                | Request, accept, decline                             |
| Talk between driver and passenger      | One-to-one chat                                      |
| Notifications about trips and requests | In-app inbox and push                                |

**Say:** The brief asks for six things, and each one is built. You sign in once, you publish, change or cancel a trip, you search, you ask to join, you talk in the app, and you are notified. One point to be clear about: the sign-in uses a test server that stands in for USJ's Microsoft account. The app is made for Android and iOS, for the USJ community only.

**Source:** `docs/concept/00-brief-verbatim.md` (captured 25 Sep 2026); `docs/concept/00-brief-addendum-2026-10-07.md`. Sign-in: `tools/keycloak/gotrue.int.test.ts`, `supabase/tests/hooks/`. In `supabase/tests/database/`: `19-publish-trip`, `38-trip-edits`, `36-cancel`, `21-search-trips`, `20-trip-read`, `28-accept`, `29-decline`, `36-send-message`, `16-inbox`. Push: `supabase/functions/notify-dispatch/dispatch.test.ts`, and slide 10 for the phone.

## 3 · The need (1:00, 40 s)

**Slide:** same campuses; less fuel, traffic and pollution; fuel costs; a group chat does not check who is in it; meeting and helping each other.

**Say:** Members of one community travel to the same campuses, often alone in their cars. The brief names the reasons to share: less fuel, less traffic, less pollution, lower costs, and people meeting and helping each other. Today someone might use a group chat, but a group chat does not check who is in it. And a taxi is not a shared trip.

**Source:** the brief's second paragraph. The group-chat and taxi comparison is ours. We have no measurement for USJ, so say no number.

## 4 · Our answer: a closed carpool (1:40, 50 s)

**Slide:** offer the trip you already make, or ask for a seat; your area and any USJ campus, both directions; looks like a taxi app, works as a carpool; weekly trips.

**Say:** Our answer is a closed carpool. A driver offers a trip they already make. A passenger asks for a seat on it. Trips go between your area and any USJ campus, in either direction, and nine campus sites are listed. It looks like a taxi app, because a map and "Where to?" are familiar. But no driver is ever sent anywhere. A driver can repeat a trip every week, holidays are skipped, and a passenger can ask for a seat every week.

**Source:** campuses: `supabase/migrations/20261222160000_b23_reference_rows.sql`, `tools/checks/campus-seed.test.ts`. Weekly: `supabase/tests/database/55-publish-repeat`, `48-materialise-series`, `21-holidays`, `84-weekly-request`, `84-weekly-accept`; the weekly seat is not recorded as tried on an emulator or a phone. No dispatch: `docs/concept/APP-CONCEPT.md` §2.

**If asked:** the nine sites count Zahle's Hazerta and Taanayel separately (`docs/design/campuses.md` Q4). We read cost sharing as fitting Law 243/2012, but USJ's legal service has not confirmed that reading.

## 5 · How a ride works (2:30, 60 s)

**Slide:** Sign in → publish → search → request → accept → chat → trip day → arrival.

**Say:** Here is one ride from start to end. You sign in. Karim publishes his Monday drive to campus. Maya searches, finds it and asks for a seat. Karim accepts, and they can chat without sharing a phone number. On the day, there is a pickup code, the driver's live position, the arrival, and marks for lateness or no-show. Plans change, so a trip or a seat can be cancelled, and the driver can edit the time, the seats and the note. One thing is missing: a driver cannot yet move the pin of a published trip in the app.

**Source:** `supabase/tests/database/19-publish-trip`, `21-search-trips`, `24-request-rpcs`, `28-accept`, `36-send-message`, `38-trip-day-start`, `41-pickup-code`, `40-arrival`, `39-no-shows`, `36-cancel`, `38-trip-edits`, `16-inbox`. Pin: `docs/td/17-limitations-and-roadmap.md`. On an Android 16 emulator every flow tagged as core has passed, across two runs on two commits, two of them on a second try (27 Dec 2026: runs 52155623892 and 52173662581).

## 6 · Easy to use (3:30, 40 s)

**Slide:** map first; results ranked by estimated detour, then time; one clear action per screen; English now, ready for French and Arabic.

**Say:** You pick a campus, drop a pin and see who already drives that way. Results are ranked by the driver's estimated detour, then by time. We designed for one clear action per screen, large touch targets and names a screen reader can read. The app is in English today, and every text is a key, so French and Arabic can be added.

**Source:** `supabase/tests/database/21-search-trips`; component tests in `apps/mobile/src/features/find/__tests__/` query by role and name; `packages/i18n/en.json`, `tools/checks/i18n.ts`; 48 dp: `apps/mobile/src/ui/Card.test.tsx`, `DateChips.test.tsx`.

**Do not say** "accessible" or "compliant" as a result: no accessibility results table and no usability test is recorded (B102, B103).

## 7 · Trust and safety (4:10, 50 s)

**Slide:** full names only in ride contexts; no phone number field; "✓ Verified"; report, block and moderation.

**Say:** There is no member directory, and no role is shown, so nobody sees whether you are a student or staff. You see a full name when there is a ride to see it on. The app never asks for a phone number. The "Verified" mark is earned by a first completed ride, or a first drive with someone on board. Members can report and block, and staff decide with a written reason and an audit trail. Car details and ratings are built, but switched off.

**Source:** `supabase/tests/database/32-profile` (person card, no phone column), `40-arrival` (the mark), `39-reports`, `40-block`, `55-sanctions` (reason required), `80-list-audit`, `84-ratings`; `apps/mobile/src/features/vehicles/`; `docs/td/11-extras.md`.

**If asked:** a member can still type a number in a chat; the app shows a tip and sends it (`ConversationScreen.test.tsx`). Do not say the chat filters abuse: the term list ships empty (`docs/sd/13-moderation-and-people-safety.md`).

## 8 · Privacy first (5:00, 50 s)

**Slide:** live position only during a trip and only to booked passengers, never stored; no background-location permission; consent and data export; chats deleted after 30 days.

**Say:** Only the driver's position is shared, only during a trip, only with the passengers booked on it, and it is never stored. The app asks for no background-location permission and uses no geofence. A driver must accept sharing before offering rides. You can export your data from the app. Chats are deleted 30 days after the trip, and a reported chat 30 days after the report is closed.

**Source:** `supabase/tests/database/48-live-sessions` (no coordinate column), `56-live-read-blocks`, `19-publish-trip` (consent required), `52-export-account`, `81-retention-chat`, `85-deletion-job`; `tools/checks/native-guard.ts`; `docs/data-inventory.yaml`; `docs/sd/10-live-location-and-arrival.md`.

**If asked:** Android is designed to keep sharing during the trip behind a visible notification, and iOS to stop when the app is not in front; neither is recorded on a phone. Account deletion can be requested in the app and a server job completes it; the public web page for it is not served (`infra/caddy/Caddyfile.tmpl`, `docs/fs/FS-16-privacy-centre-consents-export-deletion.md`).

## 9 · Security by design (5:50, 50 s)

**Slide:** row-level security on every table; every change through a checked server function; PKCE sign-in; second factor for staff; scans and attack tests; what is not done.

**Say:** The app cannot write to a table directly. Every table has row-level security, and every change goes through a server function that checks who is calling. Sign-in uses the system browser, and staff need a second factor. Each pull request runs attack tests on access, sign-in, injection and limits, and scans for secrets and vulnerable dependencies. What is not done matters too: no full penetration test of a server, and USJ's own security validation has not happened.

**Source:** `security/rls-matrix.yaml`, `security/rpc-matrix.yaml`, `supabase/tests/rls/`, `tools/keycloak/gotrue.int.test.ts`, `supabase/tests/database/46-console-staff`, `tools/pentest/`, `.github/workflows/pr-checks.yml`. Attack script: every attempt it could run was refused on a local stack on 27 Dec 2026; its two wallet cases were printed as not built (`evidence/security/demo-attacks-2026-12-27.md`). HTTPS on the test server: `uptime-probe` run 52934190163 (31 Dec 2026).

**If asked:** a test firewall (WAF) runs locally and in an automated lane, not in front of any host; USJ's WAF has never seen CoUSJ (`evidence/waf/2026-12-28/`, `docs/sd/annex-i-waf-integration-summary.md`). Gaps in the security tests are listed in `security/pt-coverage.yaml` and `docs/sd/02-standards-and-levels.md`.

## 10 · Built to last and to grow (6:40, 50 s)

**Slide:** app and console → secure edge → backend → database; one code base; campuses are configuration.

**Say:** One code base serves Android and iOS, and staff have a web console. The backend is Supabase, built on PostgreSQL, the database USJ recommends, and USJ can host it itself. Opening or closing a campus is a setting, not new code. What have we run? A chained flow of the demo passed on an Android emulator on 27 December. On an iPhone simulator, each of our four signed-in flows passed on 28 December, though not all in one run. And on 30 December, as we saw on our own phone, sign-in to the test server and a push notification worked.

**Source:**

- Architecture: `docs/td/02-architecture.md`, `infra/compose/`; campuses: `supabase/tests/database/78-admin-upsert-campus`.
- Chained demo: `android-e2e` run 52059501039, suite `demo-chain`, 27 Dec 2026. It leaves out the lock-screen pushes, the car moving on the passenger's screen, the navigation app and the console's decision.
- iPhone 17 simulator, against the test server, 28 Dec 2026: issue #74; `docs/AI-USAGE.md`.
- Real Android phone, 30 Dec 2026: **reported by the student** on 31 Dec 2026. A run shows the test push was queued on staging (`push-test` run 52735649668), not that it was sent or what the phone showed; no record of the sign-in.

**If asked about capacity:** not proven. With 20 invented members searching at once on the test server, all 20 searches succeeded, median 1.4 s including the network (half of them had searched shortly before) (`evidence/load/2026-12-26-staging-stepped-search.md`). Our 300 ms target was missed on 24 Dec (`evidence/load/2026-12-24-staging-reads.md`). Production would use USJ's Microsoft sign-in; that switch has never been tried.

## 11 · Honest limits today (7:30, 40 s)

**Slide:** test sign-in; little proven on phones; extras switched off; no deletion web page, no WAF on a host; no full penetration or usability test.

**Say:** Here is what we have not done. The sign-in is a test server, not yet USJ's. Most of our proof is automated tests. The main flows have also passed on an Android emulator, a few on an iPhone simulator, and very little has been tried on real phones. The extras are switched off. The account-deletion web page is not published, and no web application firewall sits in front of our server yet. There has been no full penetration test, only small load tests, and no usability test.

**Source:** `docs/decisions-log.md` (AT-1, Thu 17 Dec 2026); slide 10 for phones; `docs/td/11-extras.md`; `docs/td/17-limitations-and-roadmap.md`; `evidence/load/`.

## 12 · Open source and low cost (8:10, 30 s)

**Slide:** Apache-2.0, full source handed to USJ; open map data, routing and tiles; no paid service in the software, only the app stores' fees; test server US$0 billed.

**Say:** CoUSJ is open source under Apache 2.0, and USJ gets the full code. Maps come from OpenStreetMap, with open routing and tiles. The software needs no paid service. Only the app stores charge a fee, and Apple's can be waived for universities. Our test server runs on a temporary free trial.

**Source:** `LICENSE`; `tools/checks/licences.ts`; `docs/adr/0014-push-notifications.md`; `docs/adr/0017-staging-host-and-stack.md`; `docs/td/15-dependencies-licences-costs.md`. Store fees (Apple US$99 a year or waived for eligible institutions, Google US$25 once): `docs/design/01-architecture.md` §17 and `qa-bank.md`.

**If asked:** every pull request checks the licences. Push goes through Expo, Google and Apple. Google's store fee is paid once. The test server has cost nothing so far. The trial ends, and the test server moves or stops before 28 Feb 2027 (ADR 0017). An iPhone build needs an Apple developer team, which we would ask of USJ. Production hosting cost is USJ's choice; give no figure. Travel times use no live traffic.

## 13 · Ready to hand over (8:40, 30 s)

**Slide:** technical documentation, security dossier, deployment, user and administration guides; functional specification and installation guide; 4 to 6 weeks of handover support.

**Say:** A team can take this over. There are five guides: the technical documentation, the security dossier, the deployment guide, the user guide and the administration guide. There is also a functional specification and an installation guide. They are drafts today, and the security dossier says what is not done. If we win, we support USJ's technical teams for four to six weeks.

**Source:** `docs/td/`, `docs/sd/`, `docs/dg/`, `docs/ug/`, `docs/ag/`, `docs/fs/`, `docs/ig/`; the install guide was run from a fresh Linux clone on 23 Dec 2026 (`docs/ig/dry-run-2026-12-23.md`), not by another person. The handover support is the brief's condition for the winner. The handover plan is a draft (`docs/handover/handover-plan.md`).

**If asked:** the release workflow is written and has never run (`.github/workflows/release.yml`), so there is no released PDF yet.

## 14 · What comes next (9:10, 30 s)

**Slide:** finish and test on phones; ask USJ for a sign-in registration, an Apple team, a security review and hosting; switch on extras one at a time. Proposal: parking priority for carpools.

**Say:** Next, we finish version 1 and test it on phones. From USJ we would need a sign-in registration, an Apple developer team, a security review and a place to host. Then extras can be switched on one at a time: car details, ratings, an emergency screen and cost sharing. And one proposal to USJ: parking priority for carpools.

**Source:** `docs/concept/APP-CONCEPT.md` §2 and §5; `docs/td/11-extras.md`. Parking is a proposal: USJ has not answered and we have not measured its effect.

**The extras, all switched off (31 Dec 2026):**

- Built in part or whole: car details; cost sharing and your impact; ratings; emergency screen; a wallet in test mode (partly: no top up and no withdraw; no real money); saved rides and alerts; notification settings; place search; offline trip card; console statistics; group chat.
- Photo: the server and console side only; the app has no photo screen.
- Instant booking: stored choice and quote only; nothing books.
- Live traffic from a provider: not built.

Each is switched on only after its own check (design 09 §10.8). Do not promise any of them for the jury date.

## 15 · Live demo (9:40, 20 s, then 5 minutes)

**Slide:** a driver offers a trip → a member asks for a seat → they agree and chat → another campus → trip day and arrival → a report, and staff decide.

**Say:** Now let us show it. Karim offers a drive, Maya asks for a seat, they chat, we look at another campus, we run the trip day, and then a report reaches the staff, who decide. Everyone on screen is invented.

**Source and set-up:** scenes DS-02 to DS-08 of `docs/presentation/demo-script.md`, core timing 280 s. Data: `supabase/seed/demo.json`, `docs/runbooks/demo-reset.md`; after a reset, check the live-location text is published, or publishing a trip is refused.

- Sign-in (DS-01) is a clip, not part of the live demo. The page shown is the test server's: say so.
- Skip every beat that belongs to a switched-off extra (prices, ratings, car, emergency).
- Have a recorded fallback video ready (B111).
- The chained demo has passed on an emulator (slide 10). A timed run by hand on the two demo devices is not recorded (B55, B112).

## 16 · Thank you, questions

**Slide:** CoUSJ: the trips the USJ community already makes, shared.

**Say:** CoUSJ: the trips the USJ community already makes, shared. Thank you. We are happy to take your questions.

**Source:** prepared answers are in [qa-bank.md](../qa-bank.md) (drafted, not rehearsed). If asked how one person built this with an AI pair, point to `docs/AI-USAGE.md`.
