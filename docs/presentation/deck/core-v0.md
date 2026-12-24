---
marp: true
title: CoUSJ core deck v0
paginate: true
---

<!--
B55 core deck v0 (09 §10.7). Facts are as of Thursday 24 December 2026 and are checked again at gate G-Q.
Speaker notes (HTML comments under each slide) name the source of each claim. No screenshot yet: they come with
the demo tape, with student personas only.
-->

# CoUSJ

A closed carpool app for the whole USJ community

<!-- Source: docs/concept/APP-CONCEPT.md §1. -->

---

## The problem

- Fuel weighs heavily on budgets.
- Sharing trips means fewer cars, less fuel and less pollution (USJ's call).
- A group chat does not check who is in it, and a taxi is not a shared trip.

USJ's competition asks for a carpool app for students, teachers and staff, open to the USJ community only.

<!-- Source: docs/concept/00-brief-verbatim.md (the brief's first two paragraphs and its access constraint);
APP-CONCEPT §1 for the comparison with group chats and taxis. No figure is claimed: we have none measured. -->

---

## The solution

- Sign in with the USJ account. Nobody else gets in.
- Trips between a member's area and any USJ campus, both directions.
- It looks like a taxi app but works as a carpool: a passenger only joins trips that drivers already make.
- Android and iOS from one code base.

<!-- Source: APP-CONCEPT §1, §2 "Home screen"; brief "Contraintes". Sign-in uses a stand-in provider until USJ
gives us its own (docs/concept/00-brief-addendum-2026-10-07.md, APP-CONCEPT §2). -->

---

## One trip, start to finish

1. Sign in, confirm the charter.
2. The driver publishes a trip.
3. The passenger searches and asks for a seat.
4. The driver accepts. The two can now chat.
5. Both get notifications in the app when something changes.
6. On the day, riders follow the car until it arrives.

Parts of this are still being built (see "Where we are").

<!-- Source: APP-CONCEPT §3. -->

---

## The brief's functions

| The brief asks for                     | In CoUSJ                         |
| -------------------------------------- | -------------------------------- |
| Institutional sign-in                  | USJ account (single sign-on)     |
| Publish, change, cancel a trip         | Offer a ride, edit, cancel       |
| Search and view trips                  | "Where to?" and the results list |
| Handle requests to join                | Request, accept, decline         |
| Talk between driver and passenger      | 1:1 chat, no phone numbers       |
| Notifications about trips and requests | An in-app inbox and push         |

<!-- Source: brief "Fonctionnalités"; steps B08b, B28, B30, B31, B33, B35, B36, B25, B34 in docs/steps-status.yaml,
several of them still in progress on 24 December 2026. -->

---

## How it is built

- **App:** Expo and React Native, TypeScript.
- **Server:** Supabase, open source and self-hostable: Postgres, row-level security, Realtime, Edge Functions.
- **Maps:** MapLibre with OpenStreetMap; our own OSRM route server (not switched on yet: times are estimates).
- **Console:** a web app for moderators and administrators.
- Free and open-source parts, so that USJ can host it itself; push delivery is the one outside service.

<!-- Source: APP-CONCEPT §4; docs/design/01-architecture.md. Push delivery uses Expo's service with Google's and
Apple's (01 §"push delivery"), the one outside dependency in this list. -->

---

## Security and privacy

- The app cannot write to any table: every change goes through a checked server function.
- Encrypted connections (HTTPS), fictitious data only, location only with consent.
- Row-level security on every table; automated tests try to read what they must not.
- No phone numbers. No member's role is shown.
- Live location only during a trip, only to its passengers, and never stored.
- A member can export their own data. Scheduled clean-up of old data is being completed.

<!-- Source: CLAUDE.md "Database and security rules"; security/rls-matrix.yaml and the pgTAP suite run in CI
(.github/workflows/pr-checks.yml); APP-CONCEPT S0-58 for live location; docs/design/08-security-privacy.md §20
for retention, still being completed (step B43). -->

---

## Trust between members

- A "Verified" mark after a first ride, or a first drive with a rider, kept for good.
- Late cancellations, no-shows and late arrivals are recorded; moderators see the counts.
- Report and block, with a moderator's console behind it.
- Planned extras: counts on ride cards, and an emergency screen (112, 140, 125).

<!-- Source: APP-CONCEPT §2 "What others see", "Reliability", "Urgence screen"; steps B39 and B40 (in progress), B76 and B79 (planned). -->

---

## Honest limits

- A working prototype, not a service in production.
- The test server runs the app's back end, without route calculation yet.
- Not yet tested on a phone, push included (tested against a fake server only).
- iOS has not been run yet: a cloud-simulator lane is ready. An iPhone needs USJ's Apple team.
- Sign-in uses our stand-in for USJ's Microsoft sign-in.
- Money is not part of the core: a later extra, in test mode only.
- One student, with an AI pair, on free services.

<!-- Source: deploy-staging run 51474320826 (24 December 2026, succeeded); infra/compose/docker-compose.cousj.yml
(routing off until the graph is on the host); docs/notes/b06-ios-first-run.md; docs/steps-status.yaml (B13c);
APP-CONCEPT §2 "Money" and §6. Correct these lines as the runs happen: never claim a run that has not. -->

---

## Where we are, and what USJ would need

**Built and tested in the repository:** most of the core loop, the database and its rules, most of the console.

**Next:** route calculation on the server, phone tests, a full demonstration, the documents.

**From USJ:** a sign-in registration, an Apple developer team, a security review before any
production use, and a place to host.

<!-- Source: docs/steps-status.yaml; brief "Exigences de Sécurité" (USJ validates security before production). -->
