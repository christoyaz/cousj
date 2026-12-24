---
marp: true
title: CoUSJ, competition deck (DRAFT)
paginate: true
footer: 'DRAFT for review, not approved'
---

<!--
DRAFT FOR THE STUDENT TO REVIEW. NOT APPROVED, NOT REHEARSED. The single deck (B55, B112). First written Wed 23 Dec 2026;
revised Thu 24 Dec 2026 against main at 1ab1902d9, taking in the claims of the B55 core deck, which it replaces.
Slide text is what the jury sees; notes, "Proof:" and "Picture:" are in comments. "Built" means code and automated
tests in this repository, not a run on a phone. Proof lines name files; the tests were read, not re-run, for this draft.
Coverage of the brief: brief-coverage.md. Format assumed (AT-7): 10-minute pitch, 5-minute live demo, Q&A.
Timings below add up to 10:00. Re-check every "not built" line in the last week before submission.
-->

# CoUSJ

## Carpooling, for the USJ community only

A competition prototype · DRAFT

<!--
0:00, 20 s. Notes: One sentence: members of the USJ community share the trips they already drive to and from campus.
Everything you will see uses fictitious people and data.
Proof: docs/concept/APP-CONCEPT.md §1; the brief's fictitious-data line, docs/concept/00-brief-verbatim.md.
Picture: CoUSJ wordmark on navy. USJ logo only with USJ's written OK (design 07 §2): to prove (not in the repo).
-->

---

## What USJ asked for, and what CoUSJ has

| The brief asks for                     | Built in the repository                           |
| -------------------------------------- | ------------------------------------------------- |
| Institutional sign-in                  | Single sign-on, with a stand-in for USJ's account |
| Publish, change, cancel a trip         | Yes; in the app a change covers time, seats, note |
| Search and view trips                  | "Where to?", ranked results, trip page            |
| Handle requests to join                | Request, accept, decline                          |
| Talk between driver and passenger      | One-to-one chat                                   |
| Notifications about trips and requests | In-app inbox; push not yet proven on a phone      |

On Android and iOS, for the USJ community only. A working prototype that can grow.

<!--
0:20, 40 s. Notes: Start from the brief and hold the rest of the talk to it. USJ says it looks for reliable, easy to use,
innovative, maintainable and deployable solutions. The further instructions of 7 Oct add the Microsoft sign-in for the
final version, open source, WAF compatibility and full documentation.
Proof: docs/concept/00-brief-verbatim.md (captured 25 Sep 2026); docs/concept/00-brief-addendum-2026-10-07.md.
Sign-in: tools/keycloak/gotrue.int.test.ts, supabase/tests/hooks/. Trips: supabase/tests/database/19-publish-trip,
38-trip-edits, 39-trip-edit-quotes, 36-cancel .test.sql; apps/mobile/src/features/trip/__tests__/EditTripRoute.test.tsx.
Search: 21-search-trips, 20-trip-read. Requests: 28-accept, 29-decline. Chat: 36-send-message. Notifications:
16-inbox.test.sql, supabase/functions/notify-dispatch/dispatch.test.ts (push against a fake server).
Picture: the table only.
-->

---

## The need

- Members of one community travel to the same campuses
- Fewer cars means less fuel, less traffic, less pollution
- Fuel costs weigh on budgets
- A group chat does not check who is in it, and a taxi is not a shared trip
- Sharing a route helps people meet and help each other

<!--
1:00, 40 s. Notes: The fuel, traffic, pollution and friendship reasons are the brief's own; the group-chat and taxi comparison is ours. We give no figure for USJ: we have no measurement.
Proof: the brief's second paragraph, docs/concept/00-brief-verbatim.md; docs/concept/APP-CONCEPT.md §1. How many members drive: to prove (a dated USJ source
or a survey); say no number.
Picture: a simple drawing, several cars on one road up to a campus, labelled "illustration".
-->

---

## Our answer: a closed carpool

- Offer the trip you already make, or ask for a seat on one
- Between your area and any USJ campus, both directions (9 campus sites listed)
- Looks like a taxi app, works as a carpool: no driver is ever dispatched
- A driver can repeat a trip weekly, holidays skipped

<!--
1:40, 50 s. Notes: The map and "Where to?" are familiar; the rule underneath is not a taxi's. Drivers publish, passengers
join. A passenger can post a pickup pin and a driver may invite them; the driver still sets the trip. This cost-sharing
framing matters under Law 243/2012 (our reading, to be confirmed by USJ's legal service).
Booking the same seat every week is not built (B37: the database can end a standing seat, nothing creates one); what repeats today is the driver's trip. The 9 rows count Zahle's
Hazerta and Taanayel sites separately; whether Taanayel stays its own destination is open (docs/design/campuses.md Q4).
Proof: campuses: supabase/migrations/20261222160000_b23_reference_rows.sql, tools/checks/campus-seed.test.ts.
Repeats and holidays: supabase/tests/database/55-publish-repeat.test.sql, 48-materialise-series.test.sql (skipped days),
21-holidays.test.sql. No dispatch:
docs/concept/APP-CONCEPT.md §2, docs/design/08-security-privacy.md §11.1. Legal reading: to prove (USJ legal opinion).
Picture: phone mock-up of Home with the campus map and "Where to?", labelled "design mock-up" until a real screenshot.
-->

---

## How a ride works

Sign in → publish → search → request → accept → chat → trip day → arrival

- Trip day: pickup code, the driver's live position, arrival, late and no-show marks
- Changes: cancel a trip or a seat; edit time, seats and note
- Trip events also land in an in-app inbox
- A driver cannot yet move a published trip's pin in the app

<!--
2:30, 60 s. Notes: Walk the line once; the demo does it live. The database and the function for a pin change exist; the screen does not (a time change is on Edit trip,
apps/mobile/src/features/trip/__tests__/EditTripRoute.test.tsx). Push sending is built; delivery to a real phone is not proven.
Proof: supabase/tests/database/19-publish-trip, 21-search-trips, 24-request-rpcs, 28-accept, 36-send-message,
38-trip-day-start, 41-pickup-code, 40-arrival, 39-no-shows, 36-cancel, 38-trip-edits, 16-inbox .test.sql (who may call
each function: supabase/tests/rpc/); screens under apps/mobile/src/features/ with __tests__;
docs/td/17-limitations-and-roadmap.md. Push on a phone: to prove (B13c). The whole loop on a phone: to prove. On an Android emulator, single Maestro suites have passed (android-e2e runs
51526886920, arrival, and 51526829793, chat: 24 Dec 2026, on step branches); the full set has not passed.
Picture: a horizontal flow diagram of the eight steps.
-->

---

## Easy to use

- Map first: pick a campus, drop a pin, see who already drives there
- Results ranked by estimated detour, then time
- Designed for one clear action per screen, large touch targets, accessible names
- English now; every text is a key, ready for French and Arabic

<!--
3:30, 40 s. Notes: Say "designed for" accessibility, not "compliant": there is no accessibility result table and no
usability test yet.
Proof: supabase/tests/database/21-search-trips.test.sql; component tests query by role and name
(apps/mobile/src/features/find/__tests__/); packages/i18n/en.json, tools/checks/i18n.ts. 48 dp is tested on some components
(apps/mobile/src/ui/Card.test.tsx, DateChips.test.tsx); every screen, and WCAG 2.2 AA: to prove (B102). Usability: to prove (B103).
Picture: two real screenshots side by side (results, request sheet), fictitious data: to prove (a device or emulator run).
-->

---

## Trust and safety

- Full names only on trips, requests and chats; no member directory; no role shown
- No phone number field: the app has its own chat
- "✓ Verified" is earned by a first completed ride, or a first drive with a rider
- Report, block, and staff moderation with reasons and an audit trail
- Profile with faculty and campus; no photo, car details or ratings yet

<!--
4:10, 50 s. Notes: "Signed in with a USJ account" is plain text, never a badge. Today the sign-in is a test server (see the
limits slide). Do not say the chat filters abuse: the term list ships empty. A member can still type a phone number in a
chat: the app then shows a tip and sends the message anyway. A member searching sees the driver's full name.
Proof: supabase/tests/database/32-profile.test.sql (card), 40-arrival.test.sql (the mark, T-VER-2 to 9),
39-reports.test.sql, 40-block.test.sql, 55-sanctions.test.sql (reason required), 80-list-audit.test.sql; 32-profile.test.sql
(no phone column in our schemas); apps/mobile/src/features/chat/__tests__/ConversationScreen.test.tsx (the tip);
profile/__tests__/EditProfileFaculty.test.tsx; docs/sd/13-moderation-and-people-safety.md.
Picture: cropped person card with the mark, and the console's report page: to prove (screenshots).
-->

---

## Privacy first

- Live position: driver only, only during a trip, to booked passengers, never stored
- No background-location permission, no background geofence
- Consent asked before sharing; data export in the app
- Collect only what is needed: every column is listed with its purpose
- Chats deleted 30 days after the trip; a reported chat, 30 days after the report closes

<!--
5:00, 50 s. Notes: Be exact: a driver must accept sharing to offer rides. By design, Android keeps sharing during
the trip behind a visible notification when the app is not in front, and iOS stops then (neither tried on a phone). Account deletion is not finished: the server schedules and
completes it, but the app has no screen for it and the web page is not served. Some other retention rules are not built. The database deletion job has tests; it has not
been observed on a host.
Proof: supabase/tests/database/48-live-sessions.test.sql (no coordinate column), tools/checks/native-guard.ts,
supabase/tests/database/19-publish-trip.test.sql (consent required), 56-live-read-blocks.test.sql (who receives), supabase/tests/database/52-export-account.test.sql (export contents),
81-retention-chat.test.sql, 85-deletion-job.test.sql (erasure); docs/data-inventory.yaml (checked by security/inventory-check.ts); docs/sd/10-live-location-and-arrival.md. Dumps and logs free of coordinates on a real trip:
to prove (PT-LIVE-05). Behaviour on a phone: to prove.
Picture: small diagram: driver phone → private live channel → booked passengers, with "nothing stored".
-->

---

## Security by design

- Row-level security on every table; the app never writes a table directly
- Every change goes through a checked server function
- Sign-in by system browser with PKCE, membership re-checked at every token
- Staff rights by role, with a second factor; no member's role is shown
- HTTPS on the test server; the app refuses plain HTTP outside development
- Attack tests (access, sign-in, injection, limits), secret, code and dependency scans on every pull request
- Not done: external or deployed-host penetration test, TLS grade, USJ's security validation

<!--
5:50, 50 s. Notes: Say what is not done as plainly. The attack tests run against the local stack only. A test firewall
(WAF, OWASP rule set) runs on a developer machine only: nothing has run through a WAF on a host, and no WAF of USJ's
has seen CoUSJ. USJ's own security validation comes before any production use. The OWASP Top 10 table is in
docs/sd/02-standards-and-levels.md; several categories have named gaps.
Proof: security/rls-matrix.yaml, security/rpc-matrix.yaml, supabase/tests/rls/00-structure.test.sql (RLS on) and
rls/public.*.test.sql (no insert), tools/keycloak/gotrue.int.test.ts, supabase/tests/hooks/05 and 06,
46-console-staff.test.sql (mfa_required), tools/checks/cleartext-guard.test.ts, console-site.test.ts (console CSP),
tools/pentest/ (run by pnpm int:test in pr-checks) with security/pt-coverage.yaml (some cases partial or not built),
.github/workflows/pr-checks.yml (gitleaks, Semgrep, osv-scanner, zizmor), docs/sd/annex-i-waf-integration-summary.md.
HTTPS record, 24 Dec 2026: GitHub Actions uptime-probe run 51488011341 (certificates of api and idp passed) and
deploy-staging run 51599773792 (smoke test passed, HSTS sent). SEC clip (demo-script §6): not recorded;
the script security/demo-attacks.sh exists (B50), and no run of it is recorded here. Penetration test: to prove (B99).
Picture: layered diagram: app → TLS edge → server functions → row-level security → database.
-->

---

## Built to last and to grow

**Diagram to draw:** app and console → secure edge → backend → database

- One code base for Android and iOS (Expo), a web console for staff
- Self-hostable backend: Supabase on PostgreSQL and PostGIS
- Campuses are configuration, not code
- Android: a development build has started on one phone. iOS: not yet run

<!--
6:40, 50 s. Notes: PostgreSQL is what USJ's further instructions recommend. Scaling is a design estimate, not a measurement:
no load test yet. Production would run on USJ's hosting with USJ's Microsoft sign-in; that sign-in is designed to be a
configuration change, and it has not been tried.
Proof: docs/td/02-architecture.md, docs/td/15-dependencies-licences-costs.md, supabase/, infra/compose/;
78-admin-upsert-campus.test.sql (open and close a campus). Capacity: to prove (B101). Entra switch: to prove (a test
registration). Android: evidence/index.md (B04d, 10 Nov 2026, start-up only). iOS: to prove (the ios-sim workflow has only skipped runs
as of 24 Dec 2026; no video in evidence/index.md).
Picture: the architecture diagram, to be drawn from docs/td/02-architecture.md (phone, console, edge, Supabase, OSRM, tiles).
-->

---

## Open source and low cost

- Apache-2.0, full source code handed to USJ
- Open map data (OpenStreetMap), open routing and tiles
- Licence check on every pull request
- No paid service in the product; push passes through Expo, Google and Apple
- Test server: US$0 billed, on a temporary free trial

<!--
7:30, 30 s. Notes: Expo, Google and Apple push are closed services, free to use for this; an iPhone build also needs an
Apple developer team, which we ask of USJ. The trial ends; the
plan is to move or stop before 28 Feb 2027. Production hosting cost is USJ's to decide; we give no figure.
Proof: LICENSE; tools/checks/licences.ts; docs/adr/0017-staging-host-and-stack.md; docs/td/15-dependencies-licences-costs.md.
Staging: deploy-staging run 51599773792 (24 Dec 2026, main at 13c856a85) passed its smoke test; no app on a phone has
been run against it. Push services: docs/adr/0014-push-notifications.md. Routing on staging is off (times are estimates).
Real map build of Lebanon: to prove (B14a).
Picture: none.
-->

---

## Ready to hand over

- Architecture, install, deploy, operate, administer and user guides (drafts today)
- Security dossier with what is **not** done written down
- Tests first; small, reviewed pull requests
- 4 to 6 weeks of handover support to USJ's technical teams

<!--
8:00, 30 s. Notes: The documents are drafts written against the code of 23 and 24 Dec and will be re-verified. The handover line
is the brief's condition for the winner, after the results. Restore drill and runbooks for incidents are not all done.
Proof: docs/td/, docs/sd/, docs/dg/, docs/ig/, docs/ag/, docs/ug/, docs/fs/; CLAUDE.md "How work is built";
.github/workflows/pr-checks.yml. Complete and checked documents: to prove (B114). PDFs: none checked or released.
Picture: a shelf of the document covers, once PDFs exist.
-->

---

## Honest limits today

- Sign-in uses a test server (Keycloak), not yet USJ's Microsoft sign-in
- Not yet proven on phones, push included; no iOS result
- No photos, car details, ratings, wallet, pricing or CO₂ figures
- No account-deletion screen yet; no WAF on any host
- No penetration test of a server, no load or usability test

<!--
8:30, 40 s. Notes: Say it before the jury asks. A development build has launched once on an Android phone (10 Nov), which proves only that it starts. The app's 6 MB size target is missed: the check warns, and no feature is removed for it (the
student, 24 Dec; docs/td/10-mobile-app-and-console.md). The wallet, if built, is test money only; real money needs a licensed partner, a legal
opinion and STI's validation. Without an Apple team iOS stays simulator only.
Proof: docs/decisions-log.md (AT-1, Thu 17 Dec 2026: "the deck says so"); docs/td/17-limitations-and-roadmap.md;
docs/td/11-extras.md; evidence/index.md (B04d, 10 Nov 2026); docs/concept/APP-CONCEPT.md §6.
Picture: none. Plain list.
-->

---

## What comes next

1. Finish version 1 and test it on phones
2. Ask USJ for a sign-in registration, an Apple developer team, a security review and a place to host
3. Then, one at a time: car and photo, fair cost sharing and impact, ratings, emergency screen
4. Later: French and Arabic, women-only rides, weekend trips

**Proposal to USJ:** parking priority for carpools

<!--
9:10, 30 s. Notes: Planned, not built, not promised for the jury date. The parking idea is a proposal: USJ has not answered
and we have not measured its effect. The extras are planned after the core quality gate.
Proof: docs/concept/APP-CONCEPT.md §2 (Driver perks), §5; docs/td/11-extras.md, docs/td/17-limitations-and-roadmap.md.
Picture: a three-step roadmap line.
-->

---

## Live demo · 5 minutes

A driver offers a trip → a member asks for a seat → they agree and chat →
another campus → trip day and arrival → a report, and staff decide

<!--
9:40, 20 s, then the demo (5:00, scenes DS-02 to DS-08, docs/presentation/demo-script.md). With no extra built, use the
"X6 off" timing (280 s, 20 s spare). The DS-01 sign-in clip and the SEC and DEP clips of the script are not recorded and
the DEP clip still needs a rehearsal and a load test that do not exist yet; this draft leaves no time for them in the 10:00: the student decides. Prices, ratings, car and
Emergency beats of the script are skipped (not built). DS-01 shows the Keycloak page: say so.
Notes: Seeded, fictitious personas only. Have a recorded fallback video. The demo host needs the live-location notice published: without it the server refuses to publish a trip
(live_consent_required). A migration publishes the demo texts the student approved where app.env is staging or local
(20261223137000_b45_demo_legal_texts.sql and 20261224205000_b43_demo_privacy_v2.sql; docs/runbooks/demo-reset.md); check it after each reset.
Proof: supabase/seed/demo.json, docs/runbooks/demo-reset.md. A timed full run on devices: to prove (B55, B112). Fallback
video: to prove (B111).
Picture: split screen of the driver's and the passenger's phones.
-->

---

## Thank you · Questions

CoUSJ: the trips the USJ community already makes, shared

<!--
Q&A. Notes: answers to prepare in qa-bank.md (drafted, 29 answers, not rehearsed): why not WhatsApp or a commercial app; who can
sign in; what about an accident or harassment; where is the data; what if USJ refuses live sharing; what it costs to run;
how STI takes it over; why one person with an AI pair. For the last one, point to docs/AI-USAGE.md.
Proof: docs/AI-USAGE.md. Q&A bank: drafted, 29 answers, not rehearsed (B112).
Picture: the wordmark.
-->
