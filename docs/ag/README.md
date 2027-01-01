# Administration & moderation guide (AG)

> Sources: 09 §9.1 (deliverables map), §9.2 (Administration & moderation guide), §9.3 (screenshots), §9.4 (language, stubs, sign-off). Written at: B52 (draft, with chapter 09 and console screenshots), B109 (complete, signed off).

« Guide d'administration et de modération ». Added Wed 7 Oct 2026 for the addendum's _administration_ (rcm row ADD-DOC-ADMIN). It is for USJ's moderators and administrators, and for STI. It takes over chapters 07–08 of the User guide, whose numbers stay reserved there, and adds a system-administration chapter (09).

## Chapters

| #   | Chapter                               | Main sources (09 §9.2)                                               | File                                                             |
| --- | ------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 01  | Who runs CoUSJ: the staff roles       | 06 §1.1, §5.1                                                        | [01-who-runs-cousj.md](01-who-runs-cousj.md)                     |
| 02  | Console sign-in and MFA               | 06 §4, C01                                                           | [02-console-sign-in.md](02-console-sign-in.md)                   |
| 03  | Reports and moderation                | 06 §9.3                                                              | [03-reports-and-moderation.md](03-reports-and-moderation.md)     |
| 04  | Contests                              | 06 §9.4                                                              | [04-contests.md](04-contests.md)                                 |
| 05  | Users                                 | 06 §9.5                                                              | [05-users.md](05-users.md)                                       |
| 06  | Campuses, places and the calendar     | 06 §9.7–§9.8                                                         | [06-campuses-places-calendar.md](06-campuses-places-calendar.md) |
| 07  | Rules, app settings and feature flags | 06 §9.9–§9.10, the generated settings reference                      | [07-rules-settings-flags.md](07-rules-settings-flags.md)         |
| 08  | The extras' pages, as shipped         | 06 §9.12–§9.17                                                       | [08-extras-pages.md](08-extras-pages.md)                         |
| 09  | System administration                 | 06 §5.7, §9.6, §9.11; RB-MFA-RESET; the CR; 08 §20; DG 05; 01 §8.4.1 | [09-system-administration.md](09-system-administration.md)       |
| 10  | Staff FAQ                             |                                                                      | [10-staff-faq.md](10-staff-faq.md)                               |

## French « Synthèse »

[synthese.fr.md](synthese.fr.md): 1–2 pages in French, placed by the PDF template after the title page (09 §9.4). It is written when the guide is finished (B109) and checked against it at sign-off. A full French edition of this guide is added only if AT-4 fires (09 §9.4).

## Screenshots

Chapters 02 to 09 have console screenshots in `docs/ag/img/` (English, fictitious personas). `pnpm docs:screenshots` makes them: it resets the local database to the demo seed, builds the console, signs in as the demo moderator and administrator and writes the pictures over the old ones (`apps/console/e2e-shots`). It needs `pnpm dev:up` and Playwright's Chromium, and it **drops the local database**. No nightly run does it, so run it again after a console change (09 §9.3). No screenshot of the second-factor page (it shows a secret key), of Car review (cars are not switched on in the demo) or of Wallet (the page shows an error until a fault is fixed, chapter 08).

## Sign-off

TODO(docs): `Reviewed by <student> on <date> for v<version>`, filled in at B109 (09 §9.4).
