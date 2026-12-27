# Gate G-X7: comforts and group chat (B97)

> Sources: `docs/design/BUILD-STEPS.md` B89–B97 and §7, design 08 §23 (row X7), design 09 §4.8, §4.14 and §10; `docs/design/review-log.md` (X7-1 to X7-8); `docs/gates/README.md`; `CLAUDE.md`. Written at: B97. Drafted Sun 27 Dec 2026.

**This is a draft. The gate has not passed.** Written Sun 27 Dec 2026 against `main` at `e8edbf749` (#1302), by content. No test was re-run for this page: GREEN rests on the file, run or pull request named on the line.

Marks: **GREEN** = proven by the file or dated run named. **CODE** = code and tests are on `main`, not run on a phone, a simulator or a host. **OPEN** = not done, with what it waits for.

## What this gate asks

- **Its card** (`BUILD-STEPS.md` B97; 09 §10): each comfort's flag ON in staging; core suite green; docs; clip. Tag `v0.10.0` (the student).
- **The mini-gate list** (`BUILD-STEPS.md` §7): the checks, the core suite green, the flag ON in staging, the UG, TD and SD sections, a clip, the remaining-work note and the student's choice between the next extra and Phase 5.
- **The gate level** (R4, 09 §4.8, "every phase gate and mini-gate"): the table below; every line green, or accepted with a reason.
- **A grouped dependency pass** (S0-163; 09 §4.14 and §10.2): `deps/g-x7` merged, with its record, before the gate passes.
- **Order** (09 §10): no extra starts before G-Q is passed (B55, [G-Q.md](G-Q.md), not passed), and extras are gated one at a time: this gate comes after G-X6 (B88). The code here was built ahead of that order.
- **The flag** (`CLAUDE.md`): each comfort's flag stays OFF until this gate passes. Turning it on in staging is a step of the gate, done by an admin in the console (09 §5, settings), never by a migration that sets the value.
- **The plan of Sun 27 Dec** (PC manager on the student's delegation; note `decisions-27dec-plan`, PR 1307, open when this was written): extras stay off until the test sessions of Tue 29 and Wed 30 Dec are over; from Thu 31 Dec, only if the core is green, they go on in this order: emergency and ratings, comforts, car and photo, group chat, price, wallet. The core suite runs again after each batch, and a red batch goes off again. The same note keeps each extra's gate, privacy wording and sign-off. With G-Q not passed, switching on before the gate passes needs the student to accept the open lines with a reason.

The comforts and their flags: saved rides (`features.saved_searches`), notification switches (`features.notification_preferences`), place search (`features.place_search`), admin statistics (`features.admin_stats`), offline trip card (`features.offline_card`), group chat (`features.group_chat`, its own section below) and instant booking (`features.instant_booking`, last section). All are seeded `false` (`20261113100000_b11b_private_helpers.sql`; `admin_stats` in `20261225353500_b95_admin_stats.sql`). Their rows are **not editable**: the B97 gate migration makes them editable (review-log X7-8, amended 24 Dec), so none can be switched on from the console today.

## The card's checks

| #   | Check (B89, B97)                   | State | Evidence or what it waits for                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | B89: design pass                   | GREEN | Signed by Claude under the student's delegation, Tue 15 Dec (`docs/design/review-log.md`, X7).                                                                                                                                                                                                                                                                                                                                                                  |
| 2   | Each comfort's flag ON in staging  | OPEN  | All off and not editable; no gate migration.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 3   | Core suite green                   | OPEN  | The `core` suite passed on the Android emulator on `main` at `ed90a59c` on Sun 27 Dec ([run 52065457734](https://github.com/christoyaz/cousj/actions/runs/52065457734): 17 and 18 flows, 0 failed; `a11y/font-scale-2` passed on its second run), with the extras off. It must pass again with this gate's flag on. No way to run the whole suite with a flag on is built (`tools/ci/maestro-run.ts` sets a flag only for one extra's own flow). Who: a thread. |
| 4   | Docs (UG, TD, SD, FS)              | OPEN  | FS-32 is a skeleton (`TODO(docs)` throughout, status "designed"); TD 11's X7 text is out of date (it names only B93 and B95 as built); UG chapter 06 has no section and says the other comforts are not built.                                                                                                                                                                                                                                                  |
| 5   | Clip                               | OPEN  | No `e7` flow exists under `e2e/maestro/`, so there is nothing to record.                                                                                                                                                                                                                                                                                                                                                                                        |
| 6   | Dependency pass `deps/g-x7`        | OPEN  | No `evidence/deps/g-x7.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | Remaining-work note and the choice | OPEN  | Below; the choice is the student's.                                                                                                                                                                                                                                                                                                                                                                                                                             |

## The comforts, one by one

| Comfort (card "done when")                                                                                  | State | Proven                                                                                                                                                                                                                         | Not proven or not built                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Saved rides and alerts** (B91: `e7-02` passes; inventory rows)                                            | CODE  | pgTAP `88-saved-searches`; `ResultsRoute.saved`, `SavedRidesRoute`, `saved-search`, `useSavedRides` tests in `apps/mobile/src/features/find/__tests__/`; rows in `docs/data-inventory.yaml`. PRs 1225, 1244, 1251, 1258, 1262. | No `e7-02` flow. The push was never seen on a phone. Owed to this gate (decisions log): the matching job's work per run is measured, and capped if needed, before the flag goes on. A try-again state when an alert's reads fail.                                                                                                   |
| **Notification switches** (B93: each suppresses exactly its push type, never the inbox row)                 | GREEN | The "done when" rule: pgTAP `87-notification-preferences`; screen test `NotificationPreferencesRoute`. PRs 1186, 1209, 1222.                                                                                                   | No phone run, so no real push was seen to stop. The Wallet switch comes with X6.                                                                                                                                                                                                                                                    |
| **Place search** (B94: curated places with accents and common spellings; no member data leaves our servers) | CODE  | pgTAP `90-place-search`; `PlaceSearch.test.tsx`. PRs 1233, 1256, 1261.                                                                                                                                                         | Not run on a device. Whether the demo town names are complete for search was not checked. Known limit: some spellings stay too far apart ("Sayda" for Saïda).                                                                                                                                                                       |
| **Admin statistics page** (B95: aggregates match the seed; small cells suppressed)                          | CODE  | pgTAP `89-admin-stats`, `95-admin-stats-impact`; `StatsPage.test.tsx`; the accessibility check of the page in `apps/console/e2e/a11y.spec.ts`. PRs 1218, 1224.                                                                 | The design's `stats.spec` does not exist; no check of the numbers against the demo seed in a browser. Accepted: two periods compared can still narrow down a split or a count.                                                                                                                                                      |
| **Offline trip card** (B96: `e7-01` passes)                                                                 | CODE  | Tests in `apps/mobile/src/features/offline-card/__tests__/`; the store is sealed like the session. PRs 1214, 1239.                                                                                                             | No `e7-01` flow and no device run. Not built: the durable chat queue (quick messages), the car on the card. Before the flag goes on: a cancelled, blocked or sanctioned ride stays on the card until the next successful My trips read, and switching the flag off hides nothing saved until then (note `b96-offline-card-screen`). |

## Group chat (B92), its own section

**State: CODE, off.** The card's "done when": Realtime membership tests pass after roster changes (a cancelled passenger loses access at once).

- **Proven:** pgTAP `104-group-chat` and `105-group-messages` (roster, block and join filters, the topic); `group-chat.test.tsx` and `shared-thread.test.tsx`; the test WAF passes a group line (PR 1295). Other PRs: 1253, 1281, 1290.
- **Not proven:** no test over a live Realtime socket or penetration test of the group topic; no flow; never run on a phone.
- **Not built on `main`:** reporting a group line (PR 1301, the database part, open; the app side is left). A join is seen by riders already in the group only on the next message, notification, rejoin or return.
- **Accepted:** a blocked member's app receives a new line's id and can read nothing from it.
- **Order:** the plan switches group chat on after car and photo, apart from the other comforts; the pause order puts it after instant booking and wallet. B97's card covers it, so switching it on later leaves this gate open for it, or the student accepts the gate without it.

## Instant booking (B90)

**Started, not finished, and off; not part of the first comfort batch.** On `main`: the driver's choice is stored and set (PR 1274, pgTAP `105-instant-booking-settings`; `set_instant_booking`). PR 1292 (the passenger's quote) was open. Not built: the `request-ride` Edge Function, "Book now" (M27), the M19 switch, the `e7-03` flow. The plan builds it after the wallet and pauses it first.

## The gate level (R4)

| Check                                                            | State | Evidence or what it waits for                                                                                                                                                                           |
| ---------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3 (static, unit, database; nightly on staging; weekly lanes) | OPEN  | R1 is green as recorded in [G-Q.md](G-Q.md); R2 and R3 are not. Re-read at the gate. Who: a thread (lanes); the student (staging variables).                                                            |
| T-full device matrix                                             | OPEN  | No device record. Who: the phone session.                                                                                                                                                               |
| MobSF on the release-candidate APK                               | OPEN  | Only a debug-signed staging build was scanned ([25 Dec](../../evidence/security/mobsf-android-2026-12-25.md)). Who: a thread, once a release candidate exists.                                          |
| testssl on staging                                               | OPEN  | No record (G-Q). Who: the student (the `web-scan.yml` variable), then a thread.                                                                                                                         |
| Attack script (`security/demo-attacks.sh`)                       | OPEN  | On `main`; no run recorded. It has no case for any comfort. Who: a thread.                                                                                                                              |
| TalkBack pass                                                    | OPEN  | No record, for M65, M69, M70, M71 and the place search. Who: the phone session.                                                                                                                         |
| Zero quarantined flows                                           | GREEN | `e2e/maestro/quarantine.yaml` is `quarantine: []`. This says nothing is set aside, not that the flows pass.                                                                                             |
| Campus sweep against staging                                     | OPEN  | Passed on the emulator against the local stack on a branch ([run 51788094944](https://github.com/christoyaz/cousj/actions/runs/51788094944)); not against staging. Who: a thread, or the phone session. |

## Security and privacy

- **08 §23, row X7:** instant booking uses the same accept guards and hold; a saved ride stores a pin (inventory row, at most 5 a member, deleted with the account); group chat keeps every chat rule, members are the accepted passengers and the driver; per-type notification settings; place search over our own places only; statistics show totals only, no cell below 5 members; the offline card is encrypted like the session and deleted after the trip. Proof asked: matrix rows for new tables and T-INV-01. `security/rpc-matrix.yaml` carries entries for these calls; the line-by-line check against this row is owed.
- **Attack script:** the design names no X7 case. Worth adding: a cancelled passenger reading the group or joining its topic; reading another member's saved rides; `admin_stats` as a member.
- **Privacy notice:** needed before saved rides, group chat and the offline card go on. Notice v4 names none of the comforts. The planned v5 covers ratings, car and photo only, so a later version is owed. Proposed wording, **not published and not approved**:

  > **Saved rides.** You can save up to five searches (the point, the campus, the direction, the weekday and the time window) and be told when a new trip matches. They are deleted when you remove them or ask to delete your account.
  >
  > **Group chat.** The driver and the passengers with a seat on a trip can write in one chat for that trip. Everyone in it sees your name and your messages. A passenger who loses their seat loses access at once.
  >
  > **Offline trip card.** Your phone keeps an encrypted copy of your next trip (pickup, time and names), so you can open it with no network. It is removed after the trip or when you sign out.
  >
  > **Notification switches.** We store which kinds of notification you turned off.

  Before it goes to the student, a thread checks each sentence against `main`: the saved ride's stored fields, retention and export, what a group line's retention is, and exactly when an offline card is removed (see the limits above). Place search sends the words typed to our own server only; statistics show totals only.

## What is missing

| #   | Item                                                                                                                                                               | Who               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| 1   | Flows `e7-01` (offline card) and `e7-02` (saved-ride alert), run on the emulator, videos kept                                                                      | a thread          |
| 2   | A flow or a `stats.spec` for the Stats page against the seed                                                                                                       | a thread          |
| 3   | Measure the saved-ride matching job per run, and cap it if needed                                                                                                  | a thread          |
| 4   | The try-again state when a saved ride's alert cannot be read                                                                                                       | a thread          |
| 5   | Offline card: remove a cancelled, blocked or sanctioned ride without waiting for My trips, or have the limit accepted; the durable chat queue; the car on the card | a thread          |
| 6   | Check that the demo town names serve place search (B94)                                                                                                            | a thread          |
| 7   | Group chat: a test over a live Realtime socket of access after a roster change; the group-line report finished (PR 1301, then the app side)                        | a thread          |
| 8   | X7 cases in the attack script, and its run; the 08 §23 row checked line by line                                                                                    | a thread          |
| 9   | The B97 gate migration (rows editable, still `false`)                                                                                                              | a thread          |
| 10  | A way to run the `core` suite with the comforts' flags on, and that run green                                                                                      | a thread          |
| 11  | FS-32 written, TD 11 X7 brought up to date, SD 06 and 13 text, UG chapter 06 sections once on                                                                      | a thread          |
| 12  | The next privacy notice wording for the comforts, checked against the code                                                                                         | a thread          |
| 13  | `deps/g-x7` with `evidence/deps/g-x7.md`                                                                                                                           | a thread          |
| 14  | Instant booking: the rest of B90 and `e7-03` (after the wallet)                                                                                                    | a thread          |
| 15  | The comforts on a phone: push switches, saved-ride push, offline card in airplane mode, group chat between two devices, place search, TalkBack                     | the phone session |
| 16  | Approve the notice wording                                                                                                                                         | the student       |
| 17  | Publish it on staging and turn the flags on, batch by batch                                                                                                        | the PC manager    |
| 18  | G-Q and G-X6 first, or the order waived with a reason; what to do with instant booking at this gate (finish, or ship X7 without it: cutting scope)                 | the student       |

## What the student would sign

The notice wording for the comforts; the gate, naming which comforts ship (flag on in staging) and which stay off; each open line above green or accepted with a reason; leaving instant booking or group chat out, if so (cutting scope is the student's); and the choice of the next extra or Phase 5.

## Remaining work (informational, stop rule 3)

Extras not complete: X1, X3, X6 and X7 (X2, traffic only, waits for the student's answer). Then Phase 5 (B98–B114), set against the submission on Thu 14 Jan 2027 (hard deadline Mon 18 Jan, 13:00). The pace was not measured for this page.

## Sign-off (the student)

Next: another extra, or Phase 5:

Decision:

Decided by:

Date:

Tag `v0.10.0` (the student):
