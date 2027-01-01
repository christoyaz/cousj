# Functional specification (FS)

> Sources: 09 §9.1, §9.2 (Functional specification), §9.3 (FS cards), §9.4 (the `fs-coverage` gate), §3.6 (what changes in the same PR). Written at: every feature step (its card), B51 (the core cards FS-01 … FS-25 consolidated), B105 (complete, signed off).

« Spécification fonctionnelle ». Added Wed 7 Oct 2026 for the addendum's _l'ensemble des fonctionnalités de l'application_ (every feature of the application; rcm row ADD-DOC-FEAT). It is the as-built description of every feature, for STI's functional owner, the jury and the people who manage the moderators.

## One card per feature

Every feature has one card, `FS-nn`, listed in `docs/features.yaml` (id, title, actors, steps, screens, settings keys, notification types, Maestro and Playwright flow ids, `rcm.yaml` rows, status). The ids are `FS-nn`, not `F-nn`: `F-00` … `F-12` are the brief's row ids in `docs/rcm.yaml` (renamed Wed 7 Oct 2026).

| Cards                         | Features                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Steps                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| FS-01 … FS-17 (members, core) | FS-01 sign-in and eligibility · FS-02 first run: 18+, charter, driver attestation · FS-03 profile, person card and the Verified mark · FS-04 publish a one-day trip · FS-05 repeating trips · FS-06 "Where to?" search and ranked results · FS-07 trip detail and the request · FS-08 passenger pins and invites · FS-09 accept, decline, stops and warnings · FS-10 notifications: inbox, push and reminders · FS-11 one-to-one chat · FS-12 My trips, edits and cancellations · FS-13 weekly bookings · FS-14 trip day: Navigate, live location, the pickup range, arrival detection and late-arrival marks, no-shows and contests · FS-15 report and block · FS-16 privacy centre: consents, export, deletion · FS-17 help, about and the FAQ | B07–B09, B13, B24–B39, B43, AT-1 |
| FS-18 … FS-25 (console, core) | FS-18 console sign-in and MFA · FS-19 audit log · FS-20 reports and moderation · FS-21 users, staff and roles · FS-22 contests · FS-23 campuses, places and calendar · FS-24 rules, app settings and feature flags · FS-25 overview                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | B19, B20, B40–B42, B44–B46       |
| FS-26 … FS-32 (extras)        | FS-26 X1 profile photo and car details · FS-27 X2 traffic-aware ETAs · FS-28 X3 fair pricing and Impact USJ · FS-29 X4 ratings and reliability counts · FS-30 X5 Emergency · FS-31 X6 wallet in TEST MODE · FS-32 X7 comforts (one section per comfort)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | B56–B97                          |

The brief's six functions map to FS-01 (F1); FS-04, FS-05, FS-12 (F2); FS-06, FS-07 (F3); FS-07 to FS-09 and FS-13 (F4); FS-11 (F5); FS-10 (F6) (09 §9.2).

## How a card is made

- `tools/docs/features.ts` generates each card from `docs/features.yaml`, the settings, notification, RPC and screen catalogues, the RLS and RPC matrices and `docs/data-inventory.yaml` (09 §9.3). At B01b it reads `docs/features.yaml` only; the other sources come with the steps that create them. `pnpm docs:gen` runs it; CI regenerates the cards and fails on any difference (09 §9.3).
- [\_template.md](_template.md) shows the layout of every card. It holds the sections of 09 §9.2: first a table of the fields taken from `docs/features.yaml` (the actors and roles; the screens (M-ids) and console pages (C-ids); the settings keys; the notifications; the test flow ids; the brief or addendum row; the status), then the sections: the preconditions; the main and alternative flows; the business rules with their `app_settings` keys and defaults; the states, as a Mermaid diagram from 03 §3; the permissions and the data collected, both generated (09 §9.3); the errors and rate limits.
- The flows, rules and errors are written by hand in the feature's own PR (09 §3.6); so are the preconditions and the states, which no catalogue holds. Hand-written parts sit between `<!-- hand:<section> -->` and `<!-- /hand:<section> -->`; the generator keeps them when it regenerates a card. Everything outside the markers is regenerated, so it is never edited by hand.
- Any member-visible change (a screen, flow, rule, setting, notification or console page) updates its entry in `docs/features.yaml` and the hand-written parts of its card in the same PR (09 §3.6).
- The status is "shipped", or "designed, behind a flag, not enabled" (09 §9.2). Every card starts at B01 with the status `designed`.

## The `fs-coverage` gate

`docs:check` blocks a PR when a `docs/features.yaml` entry has no card, a shipped M-id or C-id is named by no card, or a card names no `rcm.yaml` row (09 §9.4). Since B01b it also refuses a card that no entry generates; the M-id and C-id part joins when the first screen ships (TODO(docs): that step).

## French « Synthèse »

[synthese.fr.md](synthese.fr.md) is the FS's short French « Synthèse », written Sat 26 Dec 2026 (09 §9.4; `BUILD-STEPS.md` B105).

## Sign-off

TODO(docs): `Reviewed by <student> on <date> for v<version>`, filled in at B105 (09 §9.4).
