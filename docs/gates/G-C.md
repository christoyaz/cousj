# G-C: core complete (B48)

**Status: not passed. Checked on Wed 23 Dec 2026 against `main` at `92a6cc7e`. The student's decision is blank.**

Sources: the B48 card (design 09 §10.6), design 05 §19.2 (Core flows), the gate rules in [README](README.md).
A line is **Met** only with a run or a file named here. **Partly** means part of it is on `main` or proven; what is
missing is written beside it. **Open** means not done, or not run. Nothing here was seen on a phone or an iOS
simulator for this record.

## Before the gate

| #   | Line                                                 | State | Evidence, or what is missing                                                           |
| --- | ---------------------------------------------------- | ----- | -------------------------------------------------------------------------------------- |
| P1  | B47 finished (the step B48 depends on)               | Open  | Limits, campus tests and the offline strip are on branches or open PRs, not on `main`. |
| P2  | G-F passed (B22)                                     | Open  | No `G-F.md`; B22 is `planned` in [steps](../steps.md).                                 |
| P3  | The notes folded (`pnpm docs:fold`)                  | Open  | `docs/notes/` holds unfolded notes, so [steps](../steps.md) lags behind `main`.        |
| P4  | Grouped dependency pass `deps/g-c` merged (09 §4.14) | Open  | No `evidence/deps/g-c.md`.                                                             |
| P5  | One whole `pnpm verify` run                          | Open  | Not run for this record.                                                               |

## The card's checks

| #   | Line                                                                                                           | State          | Evidence, or what is missing                                                                                                                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1a  | Sign-in end to end, Android and iOS                                                                            | Open           | Code and a Keycloak flow (`e2e/maestro/auth/sign-in.yaml`) are on `main`; no gate run is recorded, and no `ios-sim` run has succeeded.                                                                            |
| 1b  | Publish, edit, cancel, repeating included                                                                      | Partly         | One-day publish, edit and cancel are on `main`; pausing, resuming and ending a series, and weekly bookings, are not. No end-to-end run.                                                                           |
| 1c  | Search, requests, chat, notifications                                                                          | Partly         | On `main` with component and database tests; lock-screen text does not yet carry the kind and time (S0-122); no end-to-end run on either platform.                                                                |
| 2   | Both pin types, stops with detour, ETA and promise warning, map with Navigate, several campuses (campus sweep) | Partly         | Pins, stops, warnings and Navigate are on `main`; the campus sweep has not run.                                                                                                                                   |
| 3a  | Report, block and moderation                                                                                   | Partly         | Report and block are on `main`; reading a reported thread and removing a message is open (PR 728).                                                                                                                |
| 3b  | Location consent and privacy centre                                                                            | Partly         | Consents, export and "what we keep" are on `main`; account deletion has its server request but no app screen and no completion.                                                                                   |
| 3c  | Cancellations and no-shows recorded                                                                            | Met (database) | pgTAP suite, run below. Not seen on a device.                                                                                                                                                                     |
| 3d  | Live location from Start trip to arrival, pickup range, arrival detection, late marks (`day-03`..`day-05`)     | Open           | The code is largely on `main`; no `day-03`, `day-04` or `day-05` flow exists, and there is no iOS video.                                                                                                          |
| 4   | Store items: report, block, filter, contact, in-app deletion                                                   | Partly         | Report, block, chat filter and a help page are on `main`; in-app deletion is missing; the contact is decided, not on `main`.                                                                                      |
| 5a  | Every Core flow of 05 §19.2 green                                                                              | Open           | 11 of the 35 Core flows exist under `e2e/maestro/`; no workflow runs Maestro, so none is proven green in CI.                                                                                                      |
| 5b  | Matrix at 100 %                                                                                                | Met            | `node security/matrix-coverage.ts` on `92a6cc7e`, Wed 23 Dec 2026: "OK (42 tables, 46 column restrictions, 129 public/svc functions, 4 topic prefixes)". CI runs it in `pr-checks` (job `db`).                    |
| 6   | RCM brief rows (F-, S-, C-) show evidence                                                                      | Open           | [rcm.yaml](../rcm.yaml): 41 of 48 rows name evidence, some only in part; F-00, C-05, C-06, C-10, S-00, S-23 and S-24 name what is missing; none is `done`.                                                        |
| 7a  | T-GEO-1, T-LIVE-SCHEMA                                                                                         | Met            | `supabase/tests/database/36-arrival-events.test.sql` and `48-live-sessions.test.sql`, run below.                                                                                                                  |
| 7b  | PT-LIVE-01…06                                                                                                  | Partly         | 01 to 04 are in `supabase/tests/database/49-live-topic.test.sql`, 06 in the lint rule test; 05 is only named in a migration.                                                                                      |
| 7c  | PT-ARR-01…03                                                                                                   | Open           | Not on `main`; on branch `step/b38-pt-pen-arr`.                                                                                                                                                                   |
| 7d  | PT-LOG-01 with live location (the log-grep)                                                                    | Open           | No test on `main`.                                                                                                                                                                                                |
| 7e  | `features.live_location` ON in staging                                                                         | Partly         | Migration `20261222100000_b38a_live_switch_on.sql` turns it on and [the latest staging deploy](https://github.com/christoyaz/cousj/actions/runs/51456269052) succeeded; the value on staging was not read.        |
| 7f  | Google Play foreground-service and precise-location declarations (drafts)                                      | Partly         | The foreground-service draft is `docs/runbooks/play-foreground-service-declaration.md` on branch `step/b38-interrupt-trip` (not merged, not approved). No precise-location draft apart from its Data safety line. |

## Added by S0-144

| #   | Line                                                    | State  | Evidence, or what is missing                                                                                                                     |
| --- | ------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | Store rows for design 08 §21                            | Partly | Drafted below, not approved, not yet in §21.                                                                                                     |
| S2  | App Store privacy-label table beside Google Data safety | Partly | Drafted below, not approved.                                                                                                                     |
| S3  | Android `play-policy-insights` run once                 | Partly | The skill was not run; a by-hand check of the generated manifest, the libraries and Google's pages is in [G-C-play-check.md](G-C-play-check.md). |
| S4  | Apple Compliance Audit checklist read                   | Open   | Not done.                                                                                                                                        |

## Runs behind this record

- `pnpm db:test` on `92a6cc7e`, local stack, Wed 23 Dec 2026 23:06 UTC: `Files=335, Tests=15224`, `Result: PASS`.
- [The merge queue's `pr-checks` run on `92a6cc7e`](https://github.com/christoyaz/cousj/actions/runs/51454182264): success.
- [The staging deploy of `92a6cc7e`](https://github.com/christoyaz/cousj/actions/runs/51456269052): success.
- Nightly: the last two runs on `main` failed ([latest](https://github.com/christoyaz/cousj/actions/runs/51289775977), at `9dd27fad`); the last green one is [22 Dec](https://github.com/christoyaz/cousj/actions/runs/50995944801). No nightly has run on `92a6cc7e`.

## Draft store rows (for the student's approval)

**Draft. Not approved. Nothing is submitted. Store rules change: check each against the store's own page before use.**
After approval these rows move into design 08 §21.

| Requirement                                                   | Draft answer                                                                                                                                             | Still needed                                                             |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Apple 2.1(a): a reviewer account and a live backend           | Production signs in with USJ's Microsoft accounts only (it refuses the Keycloak stand-in), so review needs an account USJ supplies and a running server. | Only the student can ask USJ.                                            |
| Apple 3.1.3(e): services used outside the app                 | A ride is a physical service; no in-app purchase.                                                                                                        | None.                                                                    |
| Apple 3.2.1(viii) and 5.1.1(ix): money and regulated services | Store builds keep `features.wallet` off unless a licensed partner and USJ settle it.                                                                     | The student's approval.                                                  |
| Apple 2.3.6: age rating answers                               | Chat and reports between members (user content), location shared during a trip, no gambling, members confirm they are 18 or older.                       | Fill the questionnaire at submission.                                    |
| Content rights                                                | Map data is from OpenStreetMap (ODbL); the credit and its link are on every map.                                                                         | The About page's licence list is on branch `step/b26-about`, not merged. |
| Export compliance                                             | `usesNonExemptEncryption: false` (`apps/mobile/app.config.ts`). The app uses HTTPS and AES-256-GCM to protect its own stored sign-in session.            | The student confirms the exemption covers the second use.                |
| Apple 1.2: published moderation contact                       | Decided by the student on 24 Dec: privacy@demo.usj.test, answered within 2 working days; on a branch for Help and About.                                 | Land that branch and set the server setting.                             |

## Draft privacy labels (for the student's approval)

**Draft. Not approved.** Built from design 08 §20.4 and `docs/data-inventory.yaml`. No advertising, no tracking, no
analytics or crash-report SDK.

| Data                                                | App Store label (linked to the member, app functionality)                                                                            | Google Play Data safety                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Name, e-mail                                        | Contact Info: Name, Email Address                                                                                                    | Personal info: name, e-mail                                                                                  |
| Member and device ids, push token                   | Identifiers: User ID, Device ID                                                                                                      | Personal info: user IDs; Device or other IDs                                                                 |
| Pickup and departure points (stored)                | Location: Precise Location                                                                                                           | Location: precise, collected                                                                                 |
| Live position during a trip (relayed, never stored) | Proposed: covered by the row above. Whether a relayed, never-stored position counts as "collected" on its own is the student's call. | Precise location, collected and shared with the trip's passengers, ephemeral, required for drivers on a trip |
| Chat messages, reports, contest notes               | User Content: Other User Content                                                                                                     | Messages: other in-app messages; app activity: other user content                                            |
| Trips, requests, bookings, reliability events       | User Content: Other User Content                                                                                                     | App activity: other user content                                                                             |
| Photo and car (only if X1 ships)                    | User Content: Photos                                                                                                                 | Photos                                                                                                       |

Account deletion on the web: design 08 §20.11 plans a static page at `/delete-account`; it is not built, and Google
Play asks for it.

## The student's decision

_Blank. To be written by the student only._
