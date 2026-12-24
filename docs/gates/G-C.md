# G-C: core complete (B48)

**Status: not passed. Checked on Thu 24 Dec 2026 against `main` at `a7ed363f`. The student's decision is blank.**

Sources: the B48 card (design 09 §10.6), design 05 §19.2 (Core flows), the gate rules in [README](README.md).
A line is **Met** only with a run or a file named here. **Partly** means part of it is on `main` or proven; what is
missing is written beside it. **Open** means not done, or not run. Nothing here was seen on a phone or an iOS
simulator for this record. "Android run" below means the `android-e2e` workflow: an API 34 emulator in Actions, the
local stack, fictitious data and, in the full runs, a tiny test map.

## Before the gate

| #   | Line                                                 | State | Evidence, or what is missing                                                                                             |
| --- | ---------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------ |
| P1  | B47 finished (the step B48 depends on)               | Open  | B47 is `in-progress` in [steps-status](../steps-status.yaml). More tests and the campus sweep runner are in open PR 910. |
| P2  | G-F passed (B22)                                     | Open  | [G-F.md](G-F.md) is drafted and still has open lines.                                                                    |
| P3  | The notes folded (`pnpm docs:fold`)                  | Open  | `docs/notes/` holds unfolded notes, so [steps](../steps.md) lags behind `main`.                                          |
| P4  | Grouped dependency pass `deps/g-c` merged (09 §4.14) | Open  | No `evidence/deps/g-c.md`.                                                                                               |
| P5  | One whole `pnpm verify` run                          | Open  | Not run for this record.                                                                                                 |

## The card's checks

| #   | Line                                                                                                           | State          | Evidence, or what is missing                                                                                                                                                                                                                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1a  | Sign-in end to end, Android and iOS                                                                            | Partly         | `auth/sign-in.yaml`, `refused.yaml` and `sign-out-switch.yaml` passed in Android run 51573520441 (`main` at `1f8f457de`). No iOS video: every `ios-sim` run in Actions was skipped. The real USJ sign-in is AT-1.                                                                                                                                         |
| 1b  | Publish, edit, cancel, repeating included                                                                      | Partly         | One-day and weekly publish (both flows passed in that run), edit (trip time included) and cancel are in the app. Pausing, resuming and ending a series are on the server only. Weekly bookings (B37): the tables and ending a seat are on `main`, not the request, the accept or the app. The edit flow and the late passenger cancel failed in that run. |
| 1c  | Search, requests, chat, notifications                                                                          | Partly         | In the app, with component and database tests; search, accept and quick-reply flows passed on the emulator. The lock-screen text now carries the trip day and time (PR 764). `inbox-routes.yaml` has never run; no push seen on a phone; nothing on iOS.                                                                                                  |
| 2   | Both pin types, stops with detour, ETA and promise warning, map with Navigate, several campuses (campus sweep) | Partly         | Pins, stops, warnings and Navigate are on `main`; the pin, sheet and Navigate flows passed on the emulator. The campus sweep has not run (its runner is in PR 910); `find/two-campuses.yaml` has never run.                                                                                                                                               |
| 3a  | Report, block and moderation                                                                                   | Partly         | Report, block, the console's report thread and removing a message are on `main`; `safety/report-block.yaml` passed on the emulator. Reporting one chat message is open (PR 909). Moderation was not run end to end.                                                                                                                                       |
| 3b  | Location consent and privacy centre                                                                            | Partly         | Consents, export, "what we keep" and the live notice before the phone's prompt are on `main`. Account deletion completes on the server (`svc.delete_account` and its job, every ten minutes); the app has no delete screen (part 1 is PR 907).                                                                                                            |
| 3c  | Cancellations and no-shows recorded                                                                            | Met (database) | pgTAP suite, run below. Not seen on a phone.                                                                                                                                                                                                                                                                                                              |
| 3d  | Live location from Start trip to arrival, pickup range, arrival detection, late marks (`day-03`..`day-05`)     | Partly         | `tripday/live-share.yaml` (`day-03`) passed in Android run 51573520441. `day-04` and `day-05` exist, are tagged `manual` and have never run. No iOS video.                                                                                                                                                                                                |
| 4   | Store items: report, block, filter, contact, in-app deletion                                                   | Partly         | Report, block, the chat filter (its list ships empty) and a help page are on `main`; no delete screen. The contact address is in the published draft legal texts, but `support.contact_email`, which the help page uses, ships empty.                                                                                                                     |
| 5a  | Every Core flow of 05 §19.2 green                                                                              | Open           | 33 of the 35 Core flows exist (`requests/auto-withdraw.yaml` and `privacy/delete-settle-first.yaml` do not). 22 have passed at least once in an Android run; 11 never. The last full run on `main` (51573520441) failed 2 of its 22 flows. No run on `a7ed363f`. The workflow is started by hand.                                                         |
| 5b  | Matrix at 100 %                                                                                                | Met            | `node security/matrix-coverage.ts` on `a7ed363f`, Thu 24 Dec 2026: "OK (44 tables, 48 column restrictions, 144 public/svc functions, 4 topic prefixes)".                                                                                                                                                                                                  |
| 6   | RCM brief rows (F-, S-, C-) show evidence                                                                      | Open           | [rcm.yaml](../rcm.yaml): 41 of 48 rows name evidence, some only in part; F-00, C-05, C-06, C-10, S-00, S-23 and S-24 name none; no row is `done`.                                                                                                                                                                                                         |
| 7a  | T-GEO-1, T-LIVE-SCHEMA                                                                                         | Met            | `supabase/tests/database/36-arrival-events.test.sql` and `48-live-sessions.test.sql`, run below.                                                                                                                                                                                                                                                          |
| 7b  | PT-LIVE-01…06                                                                                                  | Partly         | 01 to 04 are in `49-live-topic.test.sql` and `52-live-ends.test.sql`. 05 and 06 are `partial` in `security/pt-coverage.yaml`: no search of every log after a trip with positions, and no check of an installed APK.                                                                                                                                       |
| 7c  | PT-ARR-01…03                                                                                                   | Met (database) | `proven` in `security/pt-coverage.yaml`: the `36-arrival-events`, `40-arrival` and `73-geofence-arrival` tests, run below.                                                                                                                                                                                                                                |
| 7d  | PT-LOG-01 with live location (the log-grep)                                                                    | Open           | `not_built` in `security/pt-coverage.yaml`. The WAF lane test of the same name searches for a pin's coordinates, not for live positions.                                                                                                                                                                                                                  |
| 7e  | `features.live_location` ON in staging                                                                         | Partly         | Migration `20261222100000_b38a_live_switch_on.sql` turns it on and [the staging deploy of `a7ed363f`](https://github.com/christoyaz/cousj/actions/runs/51585859794) succeeded; the value on staging was not read.                                                                                                                                         |
| 7f  | Google Play foreground-service and precise-location declarations (drafts)                                      | Partly         | The foreground-service draft is `docs/runbooks/play-foreground-service-declaration.md` (not approved; gaps in the [Play check](G-C-play-check.md)). No precise-location draft apart from its Data safety line.                                                                                                                                            |

## Added by S0-144

| #   | Line                                                    | State  | Evidence, or what is missing                                                                                                    |
| --- | ------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Store rows for design 08 §21                            | Partly | Drafted below, not approved, not yet in §21.                                                                                    |
| S2  | App Store privacy-label table beside Google Data safety | Partly | Drafted below, not approved.                                                                                                    |
| S3  | Android `play-policy-insights` run once                 | Partly | The skill was not run; a by-hand check is in [G-C-play-check.md](G-C-play-check.md).                                            |
| S4  | Apple Compliance Audit checklist read                   | Open   | The third-party checklist was not read. A stand-in list from Apple's guidelines is in [G-C-store-check.md](G-C-store-check.md). |

## Needs a phone or an iPhone run

These cannot be closed from code and tests alone. "Android" means the student's phone or an emulator (an Actions
emulator run counts for a flow); "iOS" means a simulator video with the commit.

- 1a: iOS `auth/sign-in`; Android `auth/sign-in`, `auth/refused`, `auth/sign-out-switch` again on the gate's commit.
- 1b: `publish/one-day-to-campus` (also iOS), `publish/series-and-return`, `trips/edit-notifies-free-cancel`, `trips/late-passenger-cancel`, `trips/driver-late-cancel-reason` (never run).
- 1c: `requests/auto-withdraw` (not written), `find/search-request` (also iOS), `find/post-pin-invited` (never), `requests/accept-with-warning`, `chat/quick-reply` (also iOS), `chat/read-only`, `notifications/inbox-routes` (never); a real push on the phone (no flow).
- 2: `home/where-to-campus`, `pins/no-permission-no-drag`, `map/sheet-heights` (all three also iOS), `find/two-campuses` (never), `tripday/navigate`, the campus sweep; the map on real tiles.
- 3a: `safety/report-block`; the report then handled in the console.
- 3b: `privacy/location-denied-works` (never), `privacy/export`, `privacy/delete-settle-first` (not written).
- 3c: `arrival/arrived-wrap-up` (also iOS), `arrival/contest-no-show` (never), `tripday/absent` (never).
- 3d: `tripday/live-share` (also an iOS video), `tripday/geofence-arrival` and `tripday/late-arrival` (never).
- 4: the delete screen (`privacy/delete-settle-first`, not written).
- Store 2.5.4: whether live sharing goes on with the app off screen on an iPhone (no flow).
- 5a: one green Core run, which also needs `onboarding/driver-attestation`, `links/invalid-and-foreign`, `a11y/font-scale-2` (also iOS), `a11y/landscape` (never) and `offline/banner-and-queue` (never).
- 7b, 7d: the log search after a live trip with positions (`tripday/live-share`); the installed APK check (MobSF, B50).
- 7f: the declaration video: Start trip, the notification, Arrived.

## Runs behind this record

- `pnpm db:test` on the migrations of `a7ed363f`, local stack, Thu 24 Dec 2026 12:40 UTC: `Files=383, Tests=16459`, `Result: PASS`.
- [The merge queue's `pr-checks` run on `a7ed363f`](https://github.com/christoyaz/cousj/actions/runs/51584287413): success (its `static` job logs `native-guard: OK`).
- [The staging deploy of `a7ed363f`](https://github.com/christoyaz/cousj/actions/runs/51585859794): success.
- Nightly: [run 51503793813](https://github.com/christoyaz/cousj/actions/runs/51503793813), 24 Dec 03:50 UTC at `4149e4ae`: success. No nightly has run on `a7ed363f`.
- [Android run 51573520441](https://github.com/christoyaz/cousj/actions/runs/51573520441), `main` at `1f8f457de`, Core suite: 20 flows passed; `trips/late-passenger-cancel` and `trips/edit-notifies-free-cancel` failed.
- Android runs on branches, for flows not passed in that run: [51561858747](https://github.com/christoyaz/cousj/actions/runs/51561858747) (both trips flows passed; 2 other flows failed) and [51526829793](https://github.com/christoyaz/cousj/actions/runs/51526829793) (chat, success).

## Draft store rows (for the student's approval)

**Draft. Not approved. Nothing is submitted. Store rules change: check each against the store's own page before use.**
After approval these rows move into design 08 §21.

| Requirement                                                   | Draft answer                                                                                                                                                                       | Still needed                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Apple 2.1(a): a reviewer account and a live backend           | Production signs in with USJ's Microsoft accounts only (it refuses the Keycloak stand-in), so review needs an account USJ supplies and a running server.                           | Only the student can ask USJ.                             |
| Apple 3.1.3(e): services used outside the app                 | A ride is a physical service; no in-app purchase.                                                                                                                                  | None.                                                     |
| Apple 3.2.1(viii) and 5.1.1(ix): money and regulated services | Store builds keep `features.wallet` off unless a licensed partner and USJ settle it.                                                                                               | The student's approval.                                   |
| Apple 2.3.6: age rating answers                               | Chat and reports between members (user content), location shared during a trip, no gambling, members confirm they are 18 or older.                                                 | Fill the questionnaire at submission.                     |
| Content rights                                                | Map data is from OpenStreetMap (ODbL); the credit and its link are on every map.                                                                                                   | The About page on `main` has no licence list yet.         |
| Export compliance                                             | `usesNonExemptEncryption: false` (`apps/mobile/app.config.ts`). The app uses HTTPS and AES-256-GCM to protect its own stored sign-in session.                                      | The student confirms the exemption covers the second use. |
| Apple 1.2: published moderation contact                       | Decided by the student on 24 Dec: privacy@demo.usj.test, answered within 2 working days; in the draft legal texts on `main`; Help's buttons use a server setting that ships empty. | Set the server setting.                                   |

## Draft privacy labels (for the student's approval)

**Draft. Not approved.** Built from design 08 §20.4 and `docs/data-inventory.yaml`. No advertising, no tracking, no
analytics or crash-report SDK.

| Data                                                | App Store label (linked to the member, app functionality)                                                                            | Google Play Data safety                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Name, e-mail                                        | Contact Info: Name, Email Address                                                                                                    | Personal info: name, e-mail                                                                                  |
| Member and device ids, push token                   | Identifiers: User ID, Device ID                                                                                                      | Personal info: user IDs; Device or other IDs                                                                 |
| Pickup, departure and home points (stored)          | Location: Precise Location                                                                                                           | Location: precise, collected                                                                                 |
| Live position during a trip (relayed, never stored) | Proposed: covered by the row above. Whether a relayed, never-stored position counts as "collected" on its own is the student's call. | Precise location, collected and shared with the trip's passengers, ephemeral, required for drivers on a trip |
| Chat messages, reports, contest notes               | User Content: Other User Content                                                                                                     | Messages: other in-app messages; app activity: other user content                                            |
| Trips, requests, bookings, reliability events       | User Content: Other User Content                                                                                                     | App activity: other user content                                                                             |
| Photo and car (only if X1 ships)                    | User Content: Photos                                                                                                                 | Photos                                                                                                       |

Account deletion on the web: design 08 §20.11 plans a static page at `/delete-account`; only an unpublished frame of
it is generated (`tools/www/build.ts`), and Google Play asks for it.

## The student's decision

_Blank. To be written by the student only._
