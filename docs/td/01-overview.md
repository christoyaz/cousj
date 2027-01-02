# 01 · Overview

> Sources: APP-CONCEPT §1, §3. Written at: B51 (core), B105 (complete). Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Purpose

CoUSJ is a closed carpool app for the USJ community: students, teachers and PSG staff. It looks like a taxi app but works as a carpool. A passenger only joins a trip that a driver already makes, and a driver is never dispatched. The product definition is [APP-CONCEPT](../concept/APP-CONCEPT.md); the brief is [kept verbatim](../concept/00-brief-verbatim.md).

## Version 1 scope

| In scope                                                                            | Out of scope                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------- |
| Trips between a member's area (a pin) and any USJ campus, to it or from it          | Campus-to-campus trips and free destinations |
| Repeating commutes                                                                  | Weekend trips home and events                |
| Campuses read from the `campuses` table, so opening or closing one is configuration | Campuses written into code                   |
| English, with every visible string an i18n key                                      | French and Arabic user interfaces (later)    |

## Users

| User                                                      | Client      | What they do                                                                             |
| --------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| Member (18 or over, signed in with the identity provider) | Mobile app  | Searches, requests seats, chats, reports; drives after attesting a licence and insurance |
| Moderator and admin                                       | Web console | Reports, sanctions, contests, users, staff, settings                                     |

Member roles are not shown to other members.

## The core loop

1. Sign in. First run: confirm 18 or over, accept the charter, and complete the profile.
2. A driver publishes a trip: departure pin, direction, campus, time promise, seats, optionally repeating weekly.
3. A passenger searches from a pickup pin, or posts a request pin when nothing fits.
4. The passenger requests a seat, or the driver invites them; the other side accepts or declines.
5. On acceptance the stop joins the trip, a 1:1 chat opens and reminders are scheduled.
6. Trip day: boarding, live position of the driver, arrival, then a contest window.
7. Cancellations, no-shows and disputes are recorded.

[05 · Domain logic](05-domain-logic.md) gives the states behind this loop.

## What is built on main

"Built" means the code and its automated tests are on main. It does not mean it has run on a phone or on a host.

| Area                   | Built                                                                                                                                           | Where                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Sign-in and first run  | Keycloak sign-in, age and charter steps, profile, driver attestation, restricted and update-required screens                                    | `apps/mobile/src/features/auth`, `features/onboarding`                                          |
| Publishing             | One-day and weekly repeating trips, the holiday calendar                                                                                        | `features/publish`, migrations `*_b28_*`, `*_b29_*`                                             |
| Finding a seat         | Search (the `search-trips` function, falling back to the RPC), ride requests, request pins, driver invites                                      | `features/find`, `features/requests`, `*_b30_*` to `*_b33_*`, `supabase/functions/search-trips` |
| Chat and notifications | 1:1 chat, in-app inbox, push outbox and sender functions                                                                                        | `features/chat`, `features/notifications`, `supabase/functions/notify-dispatch`                 |
| Trip day               | Boarding, pickup code, live position, arrival (tap and campus geofence), late marks, no-shows, contests, the driver interrupting a running trip | `features/trip`, `features/live`, `*_b38*`                                                      |
| Changes                | Editing the seats, note, departure time and promised arrival of one trip date, cancelling it, cancelling a seat                                 | `*_b36_*`                                                                                       |
| Safety                 | Reports, blocks, warnings, suspensions, bans                                                                                                    | `features/safety`, `*_b39_*`, `*_b40_*`                                                         |
| Privacy centre         | Consents, "what we keep", data export, part of the retention job                                                                                | `features/privacy`, `*_b43_*`                                                                   |
| Console pages          | Sign-in, route guard, Sign out, overview, reports, contests, sanctions, users, staff, settings, campuses, calendar, audit                       | `apps/console/src`                                                                              |
| Operations             | Staging host scripts, automatic staging deploy, health probe                                                                                    | `infra/`, `.github/workflows`                                                                   |

## Not built, or not proven

| Item                                                                          | State                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console sign-in and MFA                                                       | Built with component and browser tests against stand-in endpoints (step B19), and a sign-in with a real one-time code on a local stack, run in CI too (`apps/console/e2e-stack/`); none on a host is recorded. See [07](07-identity-and-access.md#console-sign-in)                                                                                                                                                                                              |
| Routing server (OSRM)                                                         | Built (step B15). The graph of 26 December 2026 was installed on staging that day ([09](09-matching-maps-routing.md)). Without a graph, quotes fall back to a straight-line estimate                                                                                                                                                                                                                                                                            |
| Weekly seat bookings ("every Monday")                                         | Built (step B37): ask, accept, renew, stop ([FS-13](../fs/FS-13-weekly-bookings.md)); no phone run is recorded                                                                                                                                                                                                                                                                                                                                                  |
| Stopping or pausing a repeating trip by its driver                            | A driver stops it from the trip's cancel sheet (end); pause and resume are database functions with no screen (step B29). Edit trip changes the times, seats and note for every week; skipping or restoring one date is a database function with no screen                                                                                                                                                                                                       |
| Account deletion                                                              | The request has an app screen and the completion runs in the database (step B43); the public web page is written, not published ([decisions log](../decisions-log.md), 23 Dec)                                                                                                                                                                                                                                                                                  |
| Changing a published trip's pin                                               | The database part exists; no app screen sends it (B36)                                                                                                                                                                                                                                                                                                                                                                                                          |
| Push on a real device                                                         | The project owner reported on 31 Dec 2026 that a push was tried on a real Android phone on 30 Dec; a run shows only that the test push was queued on staging (`push-test` run 52735649668)                                                                                                                                                                                                                                                                      |
| Extras (ratings, vehicles and fuel pricing, traffic provider, wallet, Impact) | None is switched on. Ratings, car details and parts of fair pricing, Impact and the test wallet are built behind their flags: see [11 · The extras](11-extras.md)                                                                                                                                                                                                                                                                                               |
| Microsoft Entra sign-in                                                       | No test directory exists; Keycloak stands in (decisions log, Thu 17 Dec 2026)                                                                                                                                                                                                                                                                                                                                                                                   |
| iOS and full device runs                                                      | Every core Maestro flow has passed on an Android emulator; the whole set has not, and no run of the flows on a phone is recorded. On an iPhone simulator (28 Dec 2026, staging) each of four signed-in flows passed, never all in one run ([issue 74](https://github.com/christoyaz/cousj/issues/74)); no video is filed. A workflow starts an Android build in Expo (`eas-android-build.yml`, run 52362491817); the repository records no result of that build |
| Production at USJ, store publication                                          | Not built; the university's IT department would deploy it                                                                                                                                                                                                                                                                                                                                                                                                       |

[17 · Known limitations and roadmap](17-limitations-and-roadmap.md) holds the roadmap.
