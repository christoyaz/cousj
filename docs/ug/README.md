# User guide (UG)

> Sources: 09 §9.1 (deliverables map), §9.2 (User guide), §9.3 (screenshots), §9.4 (language, stubs, sign-off). Written at: B52 (chapters 01–05 for the core), each extra's mini-gate (chapter 06), B109 (complete, signed off).

The brief asks for _un guide utilisateur_ (a user guide). This guide is for members of the USJ community who use the app. It is written in English; the French member quick-start is its « Synthèse » (below). The rcm row is ADD-DOC-FEAT for the members' side of the features (09 §9.2, the docs index's topic map).

## Chapters

| #   | Chapter                                                                                                                          | File                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 01  | Getting started: sign-in, first run with 18+ and the charter, the driver attestation                                             | [01-getting-started.md](01-getting-started.md)       |
| 02  | As a passenger: pickup pin, search, request, My trips, cancel                                                                    | [02-as-a-passenger.md](02-as-a-passenger.md)         |
| 03  | As a driver: publish, repeating trips, the time promise, requests and invites, stops and detours, edits, cancellations, Navigate | [03-as-a-driver.md](03-as-a-driver.md)               |
| 04  | On the trip day: the map, chat quick replies, arrival, « Absent », "driver didn't come", contests                                | [04-on-the-trip-day.md](04-on-the-trip-day.md)       |
| 05  | Safety and privacy: block, report, location consent, the privacy centre, export, delete; Emergency from X5                       | [05-safety-and-privacy.md](05-safety-and-privacy.md) |
| 06  | Extras: one section per shipped extra                                                                                            | [06-extras.md](06-extras.md)                         |
| 07  | Reserved: moved to the Administration & moderation guide                                                                         | [../ag/README.md](../ag/README.md)                   |
| 08  | Reserved: moved to the Administration & moderation guide                                                                         | [../ag/README.md](../ag/README.md)                   |
| 09  | FAQ (also in the app, M67)                                                                                                       | [09-faq.md](09-faq.md)                               |

Chapters 07 and 08 (the moderator and administrator chapters) moved to the Administration & moderation guide on Wed 7 Oct 2026 (ADD-DOC-ADMIN). Their two numbers stay reserved, so the other chapter numbers do not change.

## Status

The chapters were drafted on Fri 18 Dec 2026 and brought up to date with `main` on Wed 23 and Thu 24 Dec 2026, from the screens, strings and server code; no device was used. Each says in a status box what is built and what is not. Still **not built**: pausing a repeating trip and changing a trip's pin. The extras are switched off (chapter 06). Account deletion was added to this status on Sat 26 Dec 2026. Staging has had a road-routing server since 26 December 2026; route times are straight-line estimates only where it is missing or does not answer.

## French « Synthèse »: the member quick-start

[synthese.fr.md](synthese.fr.md) is the French member quick-start (1–2 pages). The PDF template places it after the title page, and it is also built on its own as `CoUSJ-Demarrage-rapide-v<version>.pdf` (09 §9.2, §9.4). A draft exists and matches the guide as of Wed 23 Dec 2026; it is checked again and signed off at B109. A full French edition of this guide is added only if AT-4 fires (USJ requires French; 09 §9.4, `BUILD-STEPS.md` AT-4).

## Screenshots

Screenshots live in `docs/ug/img/` and are never edited by hand. They are pictures the Maestro flows take (`takeScreenshot`, English, demo data, student personas only: index S0-18). To make or retake them, run the `android-e2e` workflow with the suite `look`, download both of its `android-e2e-…` artifacts (parts 1 and 2), unzip them side by side under one empty folder and run `node tools/docs/screenshots.ts <that folder>`. The tool's list says which picture each chapter uses; it cuts the phone's status bar and the DEVELOPMENT strip, halves the size, and writes nothing unless the folder holds all of them. The pictures now in the guide are from run 53188859582 (app `7249a4fa4`), on a test phone with fictitious data. Still to come:

- **Screens with a map** (marked "Picture to come" in chapters 02 and 03): the run's phone has no map data, so they are taken on a real phone.
- **Help & contact** (chapter 05), after the next app update.
- **To retake** after the next app update: Profile (`01-profile`) and Settings (`05-settings`).

## Sign-off

TODO(docs): `Reviewed by <student> on <date> for v<version>`, filled in at B109 (09 §9.4).
