---
marp: true
title: CoUSJ, competition deck (DRAFT)
paginate: true
footer: 'DRAFT for review, not approved'
---

<!--
DRAFT FOR THE STUDENT TO REVIEW. NOT APPROVED, NOT REHEARSED. Written Wed 23 Dec 2026 (B112, first draft) from the
code on the branch step/B112-deck-draft. Slide text is what the jury sees; notes, "Proof:" and "Picture:" are in
comments. "Built" means code and automated tests in this repository, not a run on a phone or a host. Proof lines name
files; no test was re-run to write this draft. Format assumed (AT-7): 10-minute pitch, 5-minute live demo, Q&A.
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

## What USJ asked for

- A working, demonstrable prototype that can grow to a real deployment
- Android and iOS, for the USJ community only
- Six functions: USJ sign-in, rides, search, requests, messages, notifications
- Reliable, easy to use, innovative, maintainable, deployable

<!--
0:20, 40 s. Notes: Start from the brief and hold the rest of the talk to it. The last line is how USJ says it judges.
The further instructions of 7 Oct add the Microsoft sign-in for the final version, open source, WAF compatibility and
full documentation.
Proof: docs/concept/00-brief-verbatim.md (captured 25 Sep 2026); docs/concept/00-brief-addendum-2026-10-07.md.
Picture: none, or four small icons for the judging words.
-->

---

## The need

- Members of one community travel to the same campuses
- Fewer cars means less fuel, less traffic, less pollution
- Fuel costs weigh on budgets
- Sharing a route helps people meet and help each other

<!--
1:00, 40 s. Notes: These are the brief's own reasons. We give no figure for USJ: we have no measurement.
Proof: the brief's second paragraph, docs/concept/00-brief-verbatim.md. How many members drive: to prove (a dated USJ source
or a survey); say no number.
Picture: a simple drawing, several cars on one road up to a campus, labelled "illustration".
-->

---

## Our answer: a closed carpool

- Offer the trip you already make, or ask for a seat on one
- Between your area and any USJ campus, both directions (9 campus sites listed)
- Looks like a taxi app, works as a carpool: no driver is ever dispatched
- Repeating weekly trips, holidays skipped

<!--
1:40, 50 s. Notes: The map and "Where to?" are familiar; the rule underneath is not a taxi's. Drivers publish, passengers
join. A passenger can post a pickup pin and a driver may invite them; the driver still sets the trip. This cost-sharing
framing matters under Law 243/2012 (our reading, to be confirmed by USJ's legal service).
Booking the same seat every week is not built (B37); what repeats today is the driver's trip. The 9 rows count Zahle's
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
- Changes: cancel a trip or a seat; edit seats and note
- Trip events also land in an in-app inbox

<!--
2:30, 60 s. Notes: Walk the line once; the demo does it live. A driver cannot yet change a published departure time or pin
in the app (database and function exist, the screen does not). Push sending is built; delivery to a real phone is not
yet proven.
Proof: supabase/tests/rpc/ (publish_trip, search_trips, create_ride_request, accept_ride_request, send_message,
start_trip, submit_pickup_code, report_arrival, cancel_trip, cancel_booking, update_trip .test.sql); screens under
apps/mobile/src/features/ with __tests__; docs/td/01-overview.md, docs/td/17-limitations-and-roadmap.md. Push on a
phone: to prove (B13c). The whole loop on a phone: to prove (device run).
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
- No phone number asked for or shown: the app has its own chat
- "✓ Verified" is earned by a first completed ride, as passenger or driver
- Report, block, and staff moderation with reasons and an audit trail

<!--
4:10, 50 s. Notes: "Signed in with a USJ account" is plain text, never a badge. Today the sign-in is a test server (see the
limits slide). Do not say the chat filters abuse: the term list ships empty. Nothing stops a member typing a phone
number in a chat, and no tip warns them (BR-06.2, not built). A member searching sees the driver's full name.
Proof: supabase/tests/database/32-profile.test.sql (card), 40-arrival.test.sql (the mark, T-VER-2 to 9),
39-reports.test.sql, 40-block.test.sql, 55-sanctions.test.sql (reason required), 80-list-audit.test.sql; docs/data-inventory.yaml (no phone field); docs/sd/13-moderation-and-people-safety.md.
Picture: cropped person card with the mark, and the console's report page: to prove (screenshots).
-->

---

## Privacy first

- Live position: driver only, only during a trip, to booked passengers, never stored
- No background-location permission, no background geofence
- Consent asked before sharing; data export in the app
- Chats deleted 30 days after the trip, unless a report or contest is open

<!--
5:00, 50 s. Notes: Be exact: a driver must accept sharing to offer rides. By design, Android keeps sharing during
the trip behind a visible notification when the app is not in front, and iOS stops then (neither tried on a phone). Account deletion is not finished: the request
exists, the erasure does not. Some other retention rules are not built. The database deletion job has tests; it has not
been observed on a host.
Proof: supabase/tests/database/48-live-sessions.test.sql (no coordinate column), tools/checks/native-guard.ts,
supabase/tests/database/19-publish-trip.test.sql (consent required), 56-live-read-blocks.test.sql (who receives), export_account (supabase/tests/rpc/svc.export_account.test.sql),
81-retention-chat.test.sql; docs/sd/10-live-location-and-arrival.md. Dumps and logs free of coordinates on a real trip:
to prove (PT-LIVE-05). Behaviour on a phone: to prove.
Picture: small diagram: driver phone → private live channel → booked passengers, with "nothing stored".
-->

---

## Security by design

- Row-level security on every table; the app never writes a table directly
- Every change goes through a checked server function
- Sign-in by system browser with PKCE, membership re-checked at every token
- Staff rights by role, with a second factor; the app refuses plain HTTP outside development
- Secret, code and dependency scans on every pull request

<!--
5:50, 50 s. Notes: Say what is not done as plainly: no penetration test, no WAF test, no TLS scan recorded. USJ's own
security validation comes before any production use. The OWASP Top 10 table is in docs/sd/02-standards-and-levels.md.
Proof: security/rls-matrix.yaml, security/rpc-matrix.yaml, supabase/tests/rls/00-structure.test.sql,
tools/keycloak/gotrue.int.test.ts, tools/checks/cleartext-guard.ts, infra/caddy/Caddyfile.tmpl,
supabase/tests/database/46-console-staff.test.sql (roles, mfa_required), apps/console/src/pages/mfa/, supabase/tests/hooks/06-hook-custom-access-token.test.sql,
.github/workflows/pr-checks.yml (gitleaks, Semgrep, osv-scanner, zizmor); docs/sd/00-summary.md. SEC clip
(demo-script §6): not built (security/demo-attacks.sh does not exist). Penetration test: to prove (B99).
Picture: layered diagram: app → TLS edge → server functions → row-level security → database.
-->

---

## Built to last and to grow

**Diagram to draw:** app and console → secure edge → backend → database

- One code base for Android and iOS (Expo), a web console for staff
- Self-hostable backend: Supabase on PostgreSQL and PostGIS
- Campuses are configuration, not code

<!--
6:40, 50 s. Notes: PostgreSQL is what USJ's further instructions recommend. Scaling is a design estimate, not a measurement:
no load test yet. Production would run on USJ's hosting with USJ's Microsoft sign-in; that sign-in is designed to be a
configuration change, and it has not been tried.
Proof: docs/td/02-architecture.md, docs/td/15-dependencies-licences-costs.md, supabase/, infra/compose/;
78-admin-upsert-campus.test.sql (open and close a campus). Capacity: to prove (B101). Entra switch: to prove (a test
registration). iOS: to prove (a simulator video; none in evidence/index.md).
Picture: the architecture diagram, to be drawn from docs/td/02-architecture.md (phone, console, edge, Supabase, OSRM, tiles).
-->

---

## Open source and low cost

- Apache-2.0, full source code handed to USJ
- Open map data (OpenStreetMap), open routing and tiles
- Licence check on every pull request
- Staging host: US$0 billed, on a temporary free trial

<!--
7:30, 30 s. Notes: Name the closed free services if asked: push goes through Expo, Google and Apple. The trial ends; the
plan is to move or stop before 28 Feb 2027. Production hosting cost is USJ's to decide; we give no figure.
Proof: LICENSE; tools/checks/licences.ts; docs/adr/0017-staging-host-and-stack.md; docs/td/15-dependencies-licences-costs.md.
Staging existed on 22 Dec 2026 (header of supabase/migrations/20261222160000_b23_reference_rows.sql); whether it serves the
whole app today: to prove (a dated smoke result). Routing on staging is off. Real map build of Lebanon: to prove (B14a).
Picture: none.
-->

---

## Ready to hand over

- Architecture, install, deploy, operate, administer and user guides (drafts today)
- Security dossier with what is **not** done written down
- Tests first; small, reviewed pull requests
- 4 to 6 weeks of handover support to USJ's technical teams

<!--
8:00, 30 s. Notes: The documents are drafts written against the code of 23 Dec and will be re-verified. The handover line
is the brief's condition for the winner, after the results. Restore drill and runbooks for incidents are not all done.
Proof: docs/td/, docs/sd/, docs/dg/, docs/ig/, docs/ag/, docs/ug/, docs/fs/; CLAUDE.md "How work is built";
.github/workflows/pr-checks.yml. Complete and checked documents: to prove (B114). PDFs: to prove (not generated).
Picture: a shelf of the document covers, once PDFs exist.
-->

---

## Honest limits today

- Sign-in uses a test server (Keycloak), not yet USJ's Microsoft sign-in
- Not yet proven end to end on phones; no iOS result
- No wallet, pricing, ratings, photos, car details or CO₂ figures yet
- Account deletion not finished; no WAF test
- No penetration, load or usability test yet

<!--
8:30, 40 s. Notes: Say it before the jury asks. A development build has launched once on an Android phone (10 Nov), which
proves only that it starts. The wallet, if built, is test money only; real money needs a licensed partner, a legal
opinion and STI's validation. Without an Apple team iOS stays simulator only.
Proof: docs/decisions-log.md (AT-1, Thu 17 Dec 2026: "the deck says so"); docs/td/17-limitations-and-roadmap.md;
docs/td/11-extras.md; evidence/index.md (B04d, 10 Nov 2026); docs/concept/APP-CONCEPT.md §6.
Picture: none. Plain list.
-->

---

## What comes next

1. Finish version 1, test it on phones, then ask USJ for its sign-in and security review
2. Then, one at a time: car and photo, fair cost sharing and impact, ratings, emergency screen
3. Later: French and Arabic, women-only rides, weekend trips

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
two need things not built; this draft leaves no time for them in the 10:00: the student decides. Prices, ratings, car and
Emergency beats of the script are skipped (not built). The script's DS-01 still names a Microsoft test directory, which
was dropped: show the Keycloak page and say so.
Notes: Seeded, fictitious personas only. Have a recorded fallback video. The demo host needs the live-location notice
published (the student's text; the seed has none, docs/runbooks/demo-reset.md): without it the server refuses to
publish a trip (live_consent_required), so the first scene and the live position both fail.
Proof: supabase/seed/demo.json, docs/runbooks/demo-reset.md. A timed full run on devices: to prove (B55, B112). Fallback
video: to prove (B111).
Picture: split screen of the driver's and the passenger's phones.
-->

---

## Thank you · Questions

CoUSJ: the trips the USJ community already makes, shared

<!--
Q&A. Notes: answers to prepare in qa-bank.md (20 or more, not written yet): why not WhatsApp or a commercial app; who can
sign in; what about an accident or harassment; where is the data; what if USJ refuses live sharing; what it costs to run;
how STI takes it over; why one person with an AI pair. For the last one, point to docs/AI-USAGE.md.
Proof: docs/AI-USAGE.md. Q&A bank: to prove (B112).
Picture: the wordmark.
-->
