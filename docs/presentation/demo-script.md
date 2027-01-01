# CoUSJ demo script

> **v0, drafted by Claude for the student's review (Sun 18 Oct 2026). Not reviewed, not accepted.**
> Nothing here is decided until the student accepts it. It is already in
> `docs/presentation/demo-script.md` (B00 scope (3); 09 §9.2), as a draft; the acceptance, when it comes, goes
> in the decisions log. _(Corrected Mon 16 Nov 2026, B01b realign: this line said the file lived in Claude's
> scratch folder only.)_
> Revised Wed 21 Oct 2026 after an independent check. Every change is listed in `fixes-r1.md` beside this
> file. It is still v0.
> Revised again the same day after a second check (`fixes-r2.md`). Every open question is now closed with the
> recommended option (§9), each to be recorded as a Step 0 decision; the doc amendments it relies on are in
> `design-fixes.md`. It is still v0.

|                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What it is          | The acceptance spec of the demo: scene → brief rows → Maestro flow → fallback (09 §9.2). Fifth among the sources of truth (repo `CLAUDE.md`)                                                                                                                                                                                                                                                                                                                                   |
| Asked for by        | `BUILD-STEPS.md` B00 scope (3): core scenes on CST plus one "Where to?" scene for a second campus (CSH, 09 OQ-10, closed in §9), then one block per extra X1–X7, each scene mapped to brief rows and to 05 §19.2 flow ids; student personas only (S0-18); "✓ Verified" for Karim Haddad, Maya Khoury and Léa Azar, nothing for Jad Tannous or a generated driver with no completed drive (S0-35, S0-38, 02 §14.3)                                                              |
| Read for this draft | `00-brief-verbatim.md`, `00-brief-addendum-2026-10-07.md`, `APP-CONCEPT.md`; `docs/rcm.yaml`; design 02 §12.1, §12.3 and §14, 03 §1.6, §3.9, §4.2 and §7, 04 §7.8, 05 §3.2, M11–M71 and §19.2, 06 §1.3, §9 and §13.3, 07 §8 and §12.2–§12.6, 08 (SEC clip, L-2), 09 §2.4, §4.5, §4.6, §4.12 and §9.2, `BUILD-STEPS.md` (B00, B55, B64–B67, B72, B79, B89–B97, B104, B111, B112, AT-7), `screen-inventory.md`, the index S0-18 … S0-158; the text of the canvas boards S1 … S13 |
| Format assumed      | USJ has not stated the presentation format. Default (index OQ-EB-09, AT-7): a 10-minute pitch, a **5-minute live demo**, then Q&A. No 3–5 minute rule appears in the brief or the addendum                                                                                                                                                                                                                                                                                     |
| Language            | English on screen (AT-4 default). On-screen copy says "USJ community", never "students"                                                                                                                                                                                                                                                                                                                                                                                        |

---

## 0. How to read a scene

- **Scene ids** are `DS-nn` for the core and `DS-Xn-m` for the extras (proposed new names, §11). A Maestro flow
  that proves a scene carries the tag `scene:DS-03` beside its suite tag (09 §2.4), and
  `tools/checks/scene-coverage.ts` checks that every scene here has a flow (09 §4.12).
- Each scene card gives: **who** (persona and device), **campus**, **state** (what must be true before the first
  tap), **screens** (05's M-ids, 06's C-ids), **sees**, **taps**, **proves**, **brief rows** (`docs/rcm.yaml`
  ids), **Maestro** (05 §19.2 ids), **fallback**, **live from** (the build step that makes it real).
- Quoted copy comes from the locked canvas boards, or from 05 and 06 where no board draws it (then the card says
  so). The boards' sample places, cars and times are replaced by the seed's (Kaslik exit, the Kia Picanto,
  Karim's 07:20 with the promise 08:05, §3 and §8). Where a
  board's copy breaks a higher source, the card quotes the corrected copy and points to the conflict
  ("§10 #19"). Copy is checked again at each step's PR, and the built screen wins over this script where they
  differ (09 §9.2 "kept current").
- Personas, places and amounts are fictitious: the seed of 02 §14 (`.test` e-mails, sentinel `X` plates, no
  phone numbers, initials avatars), with the changes of §8.

## 1. Timing

**The live demo: 5 minutes, the core only, DS-02 to DS-08.** DS-01 (sign-in and first run) is a 20-second clip
inside the pitch, because it needs the phone signed in as Yara Rizk, and DS-03 needs it signed in as Maya
Khoury (OQ-DS-7). The live run has no extra: the extras are shown in a video (§5), not in the 10 minutes, and that video
holds only the extras switched on when it is recorded (every extra is off by default in the code on Fri 1 Jan 2027; `video/shot-list.md`). The
"with X1" to "with X7" notes in the scene cards below describe that video.

| Slot | Scene                                   | Seconds          |
| ---- | --------------------------------------- | ---------------- |
| 0:00 | DS-02 Karim offers his Monday commute   | 40               |
| 0:40 | DS-03 Maya finds Karim and asks         | 60               |
| 1:40 | DS-04 Karim answers                     | 30               |
| 2:10 | DS-05 They talk in the app              | 20               |
| 2:30 | DS-06 Another campus: "Where to?" CSH   | 25               |
| 2:55 | DS-07 Trip day, live, then arrival      | 55               |
| 3:50 | DS-08 A report, and the console decides | 50               |
| 4:40 | end                                     | 280 (20 s slack) |

DS-07's trip is placed by the reset (§8.1 (3)). If a rehearsal (B112) runs over, DS-06 becomes a 25-second
clip first.

**In the pitch:** the DS-01 clip (20 s) and the SEC and DEP clips (§6).

**Backup scenes** (clips, Q&A, the backup video of B111): DS-09 edits and cancellations, DS-10 no-shows, late
arrival, contests and the person cards without the mark, DS-11 privacy, DS-12 the iPhone evidence, and every
extra block of §5. Each backup clip is recorded after its own `demo:reset`, on the state its card names.

## 2. Setup

| Item            | Default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Driver          | Karim Haddad on the PC's Android emulator (Google Play image), mirrored on the projector                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Passenger       | Maya Khoury on the student's Android phone, mirrored with scrcpy beside the emulator                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Console         | A laptop browser, signed in before the demo as the moderator, Lina Fares, and again right after the reset (the reset removes the 6-digit code setup: set it up again with the QR code off the projector). The console signs out after 15 min without a click or a key, with a warning at 13 min (06 §4.4), and nobody touches it during the 10-minute pitch, so the presenter clicks once on the console page just before the demo starts: DS-08 then starts about 4 min after that click. Staff appear on console screens only, by name only, with no affiliation (02 DQ-10's console rule; §9 OQ-DS-8) After a reset Lina signs in and sets up the authenticator again, off camera. |
| iOS             | Dated iOS simulator videos with the commit SHA, labelled "iOS simulator"; a real iPhone only if AT-2 fires                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Sign-in         | The demo identity page (Keycloak `usj-dev`, M02-D). Karim and Maya are signed in before the demo and again right after the reset; any password is typed off camera                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Notifications   | Allowed on both devices before the demo, so DS-04's lock-screen push shows and the first-time notification sheets of M21 and M27 do not take time (05 M21, M27, S0-78)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Location        | On the emulator, Karim's precise location permission ("While using the app") is granted before the demo, so his first Start trip in DS-07 shows no system prompt (05 M38: the permission is asked at Start trip, never at publish). The live path needs none on Maya's phone: her pickup comes from her Home point (§8.2 (5))                                                                                                                                                                                                                                                                                                                                                         |
| Data            | `demo:reset` against staging, under 30 s (02 §14.2), **start the demo 10 to 15 minutes after the reset** (`docs/runbooks/demo-reset.md`): Karim's trip today is placed relative to it and has left by DS-07 (§8.1 (3)). The demo profile `app_settings.profile = 'demo'` shortens the windows marked "demo" (03 §1.6: publish lead 2 min, Absent after 1 min, request expiry 1 min before departure). The reset signs everyone out: the emulator, the phone and the console sign in again right after it, before the demo (the console sets up its 6-digit code again)                                                                                                                |
| Rehearsal dates | The weekly trip (DS-02, DS-09) can be shown only from Tue 29 Dec 2026: Mon 28 Dec is a holiday                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Honesty markers | The `EnvRibbon` "STAGING · fictitious data" on every app screen (S0-4); "TEST MODE" on every wallet screen and console wallet page; amounts read "(test)" (S0-5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Network         | A phone hotspot; the backend on staging (01)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## 3. Personas (02 §14.3, demo-facing students only, S0-18)

| Persona                                    | Role in the demo                                                                                                                                                                  | ✓ Verified shows?                          | Why (02 §14.3, S0-38)                                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| **Karim Haddad**                           | The driver: publishes his Monday commute live (Kaslik exit → CST Mar Roukoz, leave 07:20, at CST by 08:05; his seeded series keeps Tuesday to Friday, §8.1 (1)); Grey Kia Picanto | **Yes**                                    | He drove T0 and T3, each with a completed booking                                                             |
| **Maya Khoury**                            | The passenger, pickup at « Kaslik exit »; wallet at US$0, so she tops up in the X6 video                                                                                          | **Yes**                                    | Her completed booking B3 on T3                                                                                |
| **Léa Azar**                               | A requester on T1 (07:05 on the first day after the reset that is not a Monday, §8.1 (5)), seen in DS-04's list; her person card in DS-10                                         | **Yes**, and it stays                      | Her completed T0 booking; her later confirmed no-show RE1 on T4 does not remove it (a milestone, not a score) |
| **Jad Tannous**                            | A new member; his request RQ1 on T1 is the one Karim sees without a mark (DS-04 row, DS-10 card)                                                                                  | **No**: nothing in its place, no "New" tag | No completed trip yet                                                                                         |
| A generated driver with no completed drive | A second result on Maya's Monday CST search (DS-03)                                                                                                                               | **No**                                     | 02 §14.3 seeds at least one on a CST morning trip (05 `find-01`); §8.2 (1) puts it on Monday                  |
| A generated driver Maya rode with          | The member Maya reports in DS-08 (never Karim or Maya, 02 §14.4)                                                                                                                  | Yes (he drove her), not shown in the scene | §8.1 (4)                                                                                                      |
| Elie Karam                                 | DS-11: a member searching T1, who sees Maya's stop only as an approximate area                                                                                                    | No                                         | No completed trip yet                                                                                         |
| Rana Nassar                                | DS-X7-1: the Wednesday 13:00 from-CST rider with a saved ride                                                                                                                     | No                                         | No completed trip yet                                                                                         |
| Yara Rizk                                  | DS-01: signed in once, not onboarded (02 §12.1)                                                                                                                                   | No                                         | Not onboarded                                                                                                 |
| Tarek Daher                                | Q&A only: the suspended member (M09); hidden from others while suspended                                                                                                          | (Yes, but nobody sees him)                 | Completed T0; his suspension removes nothing                                                                  |
| Ziad Hayek                                 | Q&A only: blocked by Karim, so Karim's trips never show to him (02 §12.3)                                                                                                         | No                                         | —                                                                                                             |
| Lina Fares, Joseph Chahine                 | Console moderator and admin, on console screens only, by name only (02 DQ-10; OQ-DS-8)                                                                                            | —                                          | —                                                                                                             |

Test-only personas (Nour Salameh, Hadi Maalouf, Omar Zein) never appear in a scene.

## 4. Core scenes (CST, plus one CSH scene)

### Scene index

| Scene | Title                                                        | Campus                      | When                 | Brief rows                                    | Maestro                                                                                                      | Live from                    |
| ----- | ------------------------------------------------------------ | --------------------------- | -------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| DS-01 | Sign in and first run                                        | CST (chosen on "About you") | pitch clip (OQ-DS-7) | F-01, S-01, S-02, S-06, C-07, ADD-AUTH        | `auth-01`, `auth-02`                                                                                         | B08, B24                     |
| DS-02 | Karim offers his Monday commute                              | CST                         | live 0:00            | F-02, O-12                                    | `pub-01`, `pub-02`                                                                                           | B28, B29                     |
| DS-03 | Maya finds Karim and asks for a seat                         | CST                         | live 0:40            | F-05, F-06, F-07, S-08, S-11, O-01, O-02      | `home-01`, `find-01`, `map-01` (with X6: `e6-01`)                                                            | B30, B31, B26; mark from B38 |
| DS-04 | Karim answers                                                | CST                         | live 1:40            | F-08, F-09, F-11, F-12, O-02, S-08            | `req-01`, `req-02`, `notif-01`, `find-01`                                                                    | B33, B34, B37, B38           |
| DS-05 | They talk in the app                                         | CST                         | live 2:10            | F-10, S-10, S-11, J-10                        | `chat-01`, `chat-02`                                                                                         | B35                          |
| DS-06 | Another campus: "Where to?" CSH                              | **CSH**                     | live 2:30            | O-13, F-05, J-05                              | `home-01`, `find-01` (its `CAMPUS_CODE=CSH` run, 09 §4.5), `find-03`                                         | B30, B47                     |
| DS-07 | Trip day, live, then arrival                                 | CST                         | live 2:55            | S-12, S-09, F-11, J-01, J-03                  | `day-03`, `day-02`, `day-04`, `arr-01`, `map-01`                                                             | B38, B38a, B38b, B38c        |
| DS-08 | A report, and the console decides                            | CST                         | live 3:50            | O-06, O-07, S-03, S-10 (Q&A tail: O-13, J-04) | `safe-01` (app half); console half: `moderation.spec` (Playwright, OQ-DS-2)                                  | B39, B40, B44, B19, B20      |
| DS-09 | Plans change: edits and cancellations                        | CST                         | backup               | F-03, F-04, F-11, O-12                        | `trips-01`, `trips-02`, `trips-03`                                                                           | B36, B37                     |
| DS-10 | No-shows, late arrival, contests, and cards without the mark | CST                         | backup               | J-01, O-07, O-02                              | `day-01`, `day-05`, `arr-02`; console: `contests.spec`                                                       | B38, B38c, B42               |
| DS-11 | Privacy by default                                           | CST                         | backup               | O-08, S-05, S-06, S-07, S-12                  | `priv-01`, `priv-02`, `priv-03`, `pin-01`, `find-01`                                                         | B27, B43                     |
| DS-12 | The same app on iPhone                                       | CST                         | backup (video)       | C-04, C-05, J-02                              | the A + i set: `auth-01`, `home-01`, `pin-01`, `map-01`, `pub-01`, `find-01`, `chat-01`, `arr-01`, `a11y-01` | B06, B21, B49                |

Every core scene's fallback is the latest green video of its Maestro flow (videos are recorded in CI, 05 §19.2),
then screenshots.

### DS-01 · Sign in and first run (pitch clip)

- **Who:** Yara Rizk, signed in once and not onboarded (02 §12.1 U-NEW); the phone, recorded (or an iOS
  simulator clip).
- **Campus:** CST, chosen by Yara on "About you".
- **State:** the seed as is. Yara's sign-in claims carry no faculty and no campus (02 §14.2 lists only `tid`,
  `oid`, `roles`), so "About you" shows.
- **Screens:** M01, M02, M02-D, M03, M06 (first run: "Before you start", then "About you", S0-78, S0-141), M11
  with the "How CoUSJ works" sheet (S0-88).
- **Sees:** the white sign-in page, USJ's logo, "Carpool with the USJ community", **Sign in with your USJ
  account**, "Only USJ members can see and offer rides." (M02) → the system browser on the demo identity page
  (M02-D) → "Signing you in…" (M03) → "Before you start": the terms in a
  scrolling box, "I accept the terms and conditions", "I'm 18 or older", Continue (M06, S0-78) → "About you":
  Faculty and Campus, Continue (S0-141; skipped when the sign-in gave both) → Home, the map with the campuses,
  and "How CoUSJ works" once, closed only by **Got it** (S0-88). Cut-in (5 s, recorded): a non-USJ account
  comes back to the sign-in page with "This account can't use CoUSJ." in a box (S0-74, S0-76).
- **Taps:** Sign in → Yara on the identity page → tick, tick, Continue → Faculty, Campus, Continue → Got it.
- **Proves:** sign-in only with the institutional account; members only; 18+ and the charter; nothing else is
  asked beyond the faculty and the campus (no role, no phone number).

### DS-02 · Karim offers his Monday commute

- **Who:** Karim Haddad, the emulator.
- **Campus:** CST Mar Roukoz, to the campus.
- **State:** after `demo:reset`. Karim has no Monday morning trip (§8.1 (1)). His `live_location@v2` consent
  is current (the seed's T0 has an ended live session, 02 §14.4; publishing needs it, 03 §4.2 step 11), so no
  consent sheet comes; the sheet is shown in DS-11 from `day-03`'s video. Notifications are already allowed
  (§2). His promise is 08:05 and he leaves at 07:20: with the default traffic factors his drive reaches CST at
  about 08:01 (Kaslik → CST is 1,339 s free-flow on staging's route server, read on Sun 27 Dec 2026, × 1.80 on
  a weekday 07:00–08:30, plus the 60 s pickup stop). Leaving at 07:25 would put him past 08:05, and
  a 07:55 promise would show every request as late for it (04 §2.3 `breaks_promise`; S0-109's red line and
  "Accept anyway?").
- **Screens:** M11, M16 (with M17 if the start is not pre-filled), M19, M20, M21, M26.
- **Sees:** Home → **Offer a ride** → "1 of 3": the route card From "Kaslik exit" (his Home point, S0-124b,
  §8.2 (5)) To "CST Mar Roukoz", the day chips, "Leave at 07:20", "At CST Mar Roukoz by 08:05", "Every week" on,
  "Every Monday · holidays are skipped" (M16, S0-100, S0-101) → "2 of 3": Seats 3 (with X1 the car row "Kia
  Picanto" over "Grey · your default car"; with X3 the row "$1.65 per seat" over "Drops as more join"; with
  X7 "Instant booking", off) → "3 of 3": the route map and the facts, **Publish** → "Your trip is published",
  "Mon …, then every Monday · To CST Mar Roukoz", with Find passengers now, Add the return trip, Done (M21,
  S0-103).
- **Taps:** Offer a ride (after 12:00 Beirut, tap swap first) → To: CST Mar Roukoz (from Recent, if his last campus shows) → the Monday chip → Leave
  at 07:20 → At CST by 08:05 → Every week → Next → Next → Publish → Done. If no Home point is set: From → Recent
  "Kaslik exit" → Confirm this point (M17), one tap more.
- **Proves:** a driver publishes a repeating trip with a time promise; the campus is picked from the list, never
  typed; holidays are skipped; one weekly trip per weekday (S0-101).

### DS-03 · Maya finds Karim and asks for a seat

- **Who:** Maya Khoury, the phone.
- **Campus:** CST Mar Roukoz, to the campus.
- **State:** after DS-02 (Karim's Monday trip exists). Maya's recent campus is CST (02 §12.3) and her recent
  pickup is Kaslik exit. The generated driver without the mark has a Monday CST trip that matches her (§8.2
  (1)). Maya is at US$0 (02 §14.4).
- **Screens:** M11, M22, M23, M35, M26, M27; with X6 also M52, M53 and the MockWallet test page.
- **Sees:** Home → **Where to?** → the page with Recent first (M22, S0-90) → CST Mar Roukoz → the trip step (after
  12:00 Beirut time it opens "From CST Mar Roukoz", and one tap on the swap button turns it to the campus; 05 M22
  then keeps that direction for the session, so DS-06 needs no swap) → From "Kaslik exit" To "CST Mar Roukoz", Monday, "Arrive
  at CST Mar Roukoz by 08:05", Every week → Search → the map and the sheet "… drivers going to CST Mar Roukoz"
  (M23): **Karim Haddad ✓** with "Pickup" over his range, "Arrives by" over 08:05 and the seats chip, and no
  "Might be tight for the driver's promise" chip (his promise holds with her stop, DS-02); below him the
  generated driver: the same row, **no check and nothing in its place**. Tap Karim's driver row → the person
  card (M35), built from the search row: **"✓ Verified"** with "Has completed a trip on CoUSJ", "Signed in with a USJ account", "Drives this trip every Monday", and with X1
  "Grey Kia Picanto" over "Plate shown once you are booked" (S1-People). A prospect's card has no faculty
  (05 M35). Back → his trip card → the trip (M26): the route and Karim's start; no other rider yet, since the trip
  was just published → **Request a seat** → the sheet (M27, S0-95): "Request a seat", "Karim Haddad · Mon … · To
  CST Mar Roukoz", "Your pickup" Kaslik exit with its range and "adds … min for the driver", "Note to the driver
  (optional)" → **Request a seat** → the strip "Request pending" (S0-110) and **Withdraw request** in the bar.
  The board's expiry line is not shown: requests show no deadline (S0-109, §10 #20). **With X6:** the sheet
  shows her balance and, since it is short, Top up first (05 M27; not drawn on S6-Detail) → "Top up", "TEST MODE
  · no real money", "How much?" $5 / $10 / $20 → $20 → Continue (M52) → the MockWallet test page in the system
  browser → back: "Completed", "+$20.00 (test)" (05 M53) → back on the sheet.
- **Taps:** Where to? → CST → (after 12:00: swap) → Monday → the time → Every week → Search → Karim's driver row →
  back → his trip card → Request a seat → note → (X6: Top up → $20 → Continue → the test page's success button →
  back) → Request a seat.
- **Proves:** search and consult available trips; ranked by the server (detour, then time); full names, no role,
  no phone number; "Verified" is earned, not given (Karim yes, the generated driver nothing); with X6, a test
  wallet that never asks for a card.

### DS-04 · Karim answers

- **Who:** Karim on the emulator, then Maya on the phone.
- **Campus:** CST Mar Roukoz.
- **State:** after DS-03, the emulator locked at the end of DS-02. Karim's To answer holds exactly three
  requests: Maya's on the Monday trip, and Léa Azar's and Jad Tannous's on T1, at 07:05 (§8.1 (2) and (5)).
- **Screens:** the lock-screen push; M13, M29; on the phone the lock-screen push and M26.
- **Sees:** the emulator's lock screen: a push that says the kind and the trip's time, no name or place (S0-122)
  → the Requests tab with its red count (M13): **To answer**: **Maya Khoury ✓** "Asks for a seat · Mon …, to
  CST" with what she adds; **Léa Azar ✓** "Asks for a seat · <T1's day>, to CST"; **Jad Tannous**, the same
  row with no check and nothing in its place. Each row is one tap target (S0-107). Maya's row → the request
  (M29): the map with the way through her stop dashed, "Maya Khoury asks for a seat", "Mon … · to CST", "Kaslik
  exit", "Adds … · at CST …, your promise 08:05", her note, Decline and **Accept** side by side (S0-108); no red
  late line, so Accept asks no "Accept anyway?" (S0-109; the promise holds, DS-02) → **Accept**. On the phone:
  "Request accepted" over "Your Mon 07:20 trip is booked" (S10-Push, S0-122); her trip is booked and a chat with
  Karim Haddad exists (05 M29).
- **Taps:** unlock → Requests → Maya's row → Accept.
- **Proves:** the driver manages requests with the full picture; notifications about requests and trips; the
  Verified mark on passengers' rows the same way as on drivers' (Maya, Léa yes; Jad nothing, no "New" tag). Their
  person cards are in DS-10. On request: a stop that breaks the promise asks "Accept anyway?" (`req-01`); a
  passenger's other pending requests show "Withdrawn automatically" (`req-02`, on its own setup).

### DS-05 · They talk in the app

- **Who:** Maya on the phone, Karim on the emulator.
- **Campus:** CST Mar Roukoz.
- **State:** after DS-04 (the booking opened the chat; a chat is per booking, 02 §6.5.1).
- **Screens:** M14, M42.
- **Sees:** Chats → the chat for Monday's trip (M42): the header "Karim Haddad ✓" with "Mon … · To CST 07:20"
  under it (S0-120); Maya types "Hi Karim, I'll be at the Kaslik exit, by the bus stop."; Karim answers
  "Perfect, see you Monday!" (members' own words, not app copy); no phone number anywhere. No quick-reply chips
  today: they show only on trip day (S0-120), as in DS-07.
- **Taps:** Chats → the Monday chat → type → send; Karim: Chats → the chat → type → send.
- **Proves:** drivers and passengers talk without exposing a phone number; the chat exists only between booked
  people and becomes read-only 7 days after the trip (S0-126; `chat-02`); people who share a route meet.

### DS-06 · Another campus: "Where to?" CSH

- **Who:** Maya on the phone.
- **Campus:** **CSH Humanities** (Beirut, Ras El Nabaa), the second campus of 09 OQ-10.
- **State:** a Wednesday morning trip to CSH matches Maya's Kaslik exit pickup (§8.2 (2)).
- **Screens:** M11, M22 (campus step, then trip step), M23.
- **Sees:** Home's map with every active campus as a marker (zoomed out, the three Rue de Damas campuses group as
  "3 campuses · CSM, CSH, CIS", S0-47) → **Where to?** → All campuses → "CSH Humanities" over "Beirut, Ras El
  Nabaa" → the trip step for Wednesday → Search → "… drivers going to CSH Humanities": other drivers, and no CST
  trip among them.
- **Taps:** Home → Where to? → CSH Humanities → Wednesday → "Arrive at CSH Humanities by" one time from 08:00 to 08:30 (07:30 finds nothing) → Search. The trip step opens towards the
  campus, the direction kept from DS-03 for the session (05 M22).
- **Proves:** a campus is a choice, not a fork: every active USJ campus in the same app and the same screens
  (S0-30). A juror may name any active campus; the seed has a trip to or from each one (02 §14.4, B104).

### DS-07 · Trip day, live, then arrival

- **Who:** Karim on the emulator (a scripted route), Maya on the phone.
- **Campus:** CST Mar Roukoz.
- **State:** Karim's trip today with Maya's booking, which has already left: the reset runs 10 to 15 minutes before the demo (§2 Data, §8.1 (3)). Start trip is allowed from 15 min before departure (05 M36); an arrival only
  after departure (03 §4.7). Maya's pickup is Karim's start, Kaslik exit (02 §14.3; §9 OQ-DS-6), so she boards
  right after Start trip, by her pickup code (03 BK-5; the student's decision of Wed 16 Dec 2026: only a seat boarded
  by code earns the "✓ Verified" mark, DL-19). The trip is created 8 min ahead, so the "Pickup in 15 minutes" push of S10-Push goes out at the first
  tick after the reset, before the demo starts (03 §3.20): the scene does not count on it; that push is in the backup
  video.
- **Screens:** M11, M36, M37 (the first time only), M40; with X4 M48 from the wrap-up; with X5 the M36 button
  (M50 is in DS-X5-1).
- **Sees:** Maya's Home card: the trip, "Ride hasn't started yet", **Open trip day** (S0-86). Karim: Home card →
  Open trip day → **Start trip** → **Navigate**: the first time the sheet "Navigate with" (Google Maps, Waze,
  Other app; "We'll remember it."), then it opens directly (S0-114). Karim's peek (S0-113): "Next stop · …",
  "1 Maya Khoury", "Kaslik exit", **I'm here**, and "Absent · …", already open since the trip left (greyed until
  1 min after the pickup in the demo profile; 5 min otherwise). No sharing badge on the map: the phone's own notification says the location is
  shared (S0-113b). Maya: "On the way · live" with the small red dot, Karim's car moving on the map,
  and the promise under "Arrives by". The car reaches CST: Karim taps **Arrived**; this soon after the departure the app
  first warns "This is earlier than the trip could arrive. Confirm to record it anyway." and Karim
  taps the warning to confirm (03 §3.9; the campus geofence alone is refused that early); the scene arrives inside the span where the warning shows, §8.1 (3) → the wrap-up sheet on both phones:
  "Arrived at CST …", "On time" (S0-116); sharing ends. With X4: "Rate Karim Haddad" (05 M40; the board's "Rate
  Karim", §10 #19). With X5: the Emergency button at the top end of the map, in the back button's shape (48 dp,
  white with its shadow on Android, no edge) with the red icon only (S0-113b).
- **Taps:** Maya: Home → Open trip day. Karim: Home → Open trip day → Start trip → Navigate → Google Maps → back →
  I'm here → types Maya's 4-digit pickup code, which her trip day shows (boarded by code) → Arrived → the warning, if
  it shows, to confirm → close the sheet. Maya: shows her code → close the sheet.
- **Proves:** location is shared only after the driver's explicit consent, only with the booked passengers, only
  from Start trip to arrival, with a foreground service and no background-location permission, never stored
  (S0-58, 08 L-2); the promise is checked at the campus; turn-by-turn stays in the member's own map app.
- **Timing:** a late scene still works: Start trip is allowed on a trip the clock has already started, and
  sharing starts then (03 §4.7 `start_trip`, S0-58). An early one does not: an arrival before the departure
  time is refused, the geofence's included (03 §4.7 `report_arrival`: `now ≥ departure_at`, else `too_early`).
  The departure has passed by DS-07 (§8.1 (3)) and the scripted drive takes most of the scene. If the arrival is
  refused anyway, DS-07 plays its fallback video.

### DS-08 · A report, and the console decides

- **Who:** Maya on the phone; then the moderator, Lina Fares, in the laptop browser (by name only, §9 OQ-DS-8).
- **Campus:** CST Mar Roukoz (the report is about a past CST trip).
- **State:** Maya has a past CST ride with a generated driver whose chat holds a message asking for cash (§8.1
  (4)). The console is signed in and was last clicked just before the demo started, about 4 min earlier, inside its 15-minute
  idle limit (§2; 06 §4.4). Its sign-in with the USJ account and the 6-digit code is a 3-second recorded cut-in
  (C01). The seeded report RP1 (Maya's, filed on her chat with Karim, assigned to Lina Fares, 02 §12.1) is not
  opened (§8.2 (8)). The open filter also shows the seed's open « asked me for cash » report (02 §14.4 Safety).
- **Screens:** M14, M42, M62 (two sheets, S0-127); C01 (cut-in), C02, C03.
- **Sees:** Chats → the chat with the generated driver → ⋯ → **Report** → "Report <full name>", "What happened?",
  "Asked for cash or more money" → "Add details (optional)", "Attach my messages with <full name>" (ticked), "Also block <full name>" (the board says the given
  name, §10 #19) → "A moderator reviews every report. <full name> isn't told who reported." → **Send report**.
  The laptop: the Overview's "Needs you" list (C02, S0-135) → its open-reports row, whose link filters on open
  reports → the queue (C03), oldest first (06 §9.3): the seed's « asked me for cash » report, then Maya's new
  one, "Asked for cash or more money" from Maya Khoury, just filed → Maya's report: on the left the header with
  **Take**, the report and the evidence captured when it was filed, the messages drawn as a chat; on the right
  the **Decide** panel (S0-136) → **Take** (the report goes from open to in review, assigned to Lina Fares: 06
  §9.3 "open ──take──▶ in_review", 03 `admin_assign_report`) → **Warn this member** → a reason → **Confirm warning** → the
  report is actioned and the warn appears in its Audit trail block (06 §9.3; its acceptance is "take → view
  evidence → warn"). The audit log page itself (C11) is an admin's (06 §9.11).
- **Taps:** ⋯ → Report → the category → "Attach my messages with <full name>" (stays ticked) → Also block → Send report; on the laptop: the open-reports row → Maya's
  report (the second row) → Take → Warn this member → reason → Confirm warning.
- **Proves:** reporting and moderation with a reason and an audit record; access by role (a moderator warns and
  suspends; a ban and the audit log are an admin's). The warned member is a generated member, never Karim or
  Maya (02 §14.4).
- **Q&A tail (outside the 5:00):** Campuses (C07; a moderator reads it, an admin edits it): the nine campuses
  with their code, trips in the next 7 days and status; campuses are configuration, not code (S0-30;
  `config.spec`).

### DS-09 · Plans change: edits and cancellations (backup)

- **Who:** Karim, then Maya. **Campus:** CST Mar Roukoz.
- **State:** after DS-04 (Maya booked on Karim's Monday trip). The late-cancel parts run on the flows' own
  setups (`trips-02`, `trips-03` script the other side, 05 §19.2), because no seeded trip is within 12 h or 2 h at
  an unknown demo hour.
- **Screens:** M26, M30, M31, M32 (a sheet, S0-111); the lock-screen push.
- **Sees:** Karim on Monday's trip: **Edit trip** → "Only Mon …" / "Every Monday" → Only Mon … → "Leave at 07:30"
  → "At CST Mar Roukoz by 08:15" → **Save changes** (S0-111). Both times move by 10 min, as on S8-Changes. The edit
  keeps the publish rules (03 §4.2 `update_trip`): the promise must be at least the free-flow drive (about 22 min on the measured route) after
  the departure (03 §4.2 step 6; 04 §3.8 ETA-1), or the edit is refused, and 08:15 also stays after the estimate
  with traffic, about 08:11 (as in DS-02), so no late-risk confirmation comes. Maya: a push with the kind and the
  trip's time (S0-122; its copy is not drawn on S10-Push) → the strip "Departure moved: 07:20 → 07:30 · Review"
  (S8-Changes, S0-67) → the sheet "Karim Haddad changed Monday's trip" (05 M32; the board says "Karim", §10 #19),
  each change struck through → the new value (the departure 07:20 → 07:30, her pickup, "At CST by" 08:05 →
  08:15), **Keep my seat** / **Cancel for free**. A driver who cancels within 12 h must give a reason, and the
  passenger sees it (`trips-03`). A passenger who cancels within 2 h sees the late terms from the server before confirming
  (`trips-02`).
- **Proves:** edit and cancel, every edit notifies, free cancel after a change, the late rules shown before
  confirming; one Monday changes, the weekly trip stays.

### DS-10 · No-shows, late arrival, contests, and cards without the mark (backup)

- **Who:** Karim, a scripted passenger, the console moderator. **Campus:** CST Mar Roukoz.
- **State:** the seed (Léa's and Jad's requests on T1, §8.1 (2)). The console's contest queue (C04) lists
  `disputes` rows (06 §9.4), so it shows the seed's disputed passenger no-show (02 §14.4 Marks and Bookings);
  the seed's pending late arrival has no dispute and is not in it. The no-show, contest and late-arrival parts
  run on `day-01`, `day-05` and `arr-02`'s setups: the late-arrival mark comes from `day-05`'s video, and the
  contest sheet (M41, one sheet for both marks, S0-116) from `arr-02`'s, on the no-show.
- **Screens:** M13, M29, M35; M36, M39, M40, M41; C04.
- **Sees:** Karim's Requests → Léa Azar's request (M29) → her name → her person card (M35): **"✓ Verified"** with
  "Has completed a trip on CoUSJ" (she keeps it after her confirmed no-show RE1, S0-38; with X4 the counts show
  "1 no-show" beside it, DS-X4-1). Back → Jad Tannous's request → his card: "Signed in with a USJ account" and
  nothing where the mark would be. Trip day: Absent opens 1 min after the pickup in the demo profile (5 min
  otherwise) → "Mark … as absent?" with "… can contest within 3 min." (S0-115; the demo is set to 3 minutes) → the passenger contests ("Under
  review") → the console's contests (C04). A car that reaches CST 6 min after the promise gets the late-arrival
  mark in the wrap-up; Karim can contest it ("Why were you late?").
- **Proves:** reliability is recorded fairly, with a 24-hour contest and a human decision; the Verified mark is
  a milestone on the person card too (Léa yes, Jad nothing).

### DS-11 · Privacy by default (backup)

- **Who:** Maya; Elie Karam for the search view. **Campus:** CST Mar Roukoz.
- **State:** the seed; location permission denied on the phone. Elie is linked to nobody (02 §12.1 U-UNR).
- **Screens:** M22, M17, M23, M26 (prospect), M15, M58, M59, M60, M61; M38 in a cut-in.
- **Sees:** location permission denied, and "Where to?" still works: the pin placed by a tap on the map or a
  common spot (no drag, no nudge buttons; the tip "Choose a nearby corner or landmark rather than your front
  door.", S0-92). Elie Karam searches CST for T1's morning (§8.1 (5)) from Zouk Mosbeh, arriving at 07:45: T1's trip page (M26,
  prospect) shows Maya's stop only as an approximate area, "Near … (approximate)", with no name (S0-95). Maya: Profile →
  Privacy centre: "What CoUSJ keeps about you", Consents (each with its version and date; "Live location
  sharing", "Needed to offer rides"; for a passenger who never offered a ride that row says "asked when you offer one"), Download my data → the push when the file is ready → the share sheet;
  Delete my account (always startable, S0-143; shown once S11-Privacy is redrawn before B43, §10 #7). Cut-in
  (5 s, `day-03`'s video): the first-publish sheet "Live location while you drive", Share my location / Not now
  (M38).
- **Proves:** consent before geolocation; other riders' stops stay approximate before booking; data
  minimisation; export and deletion in the member's hands.

### DS-12 · The same app on iPhone (backup video)

- **Who:** the same personas in the iOS simulator. **Campus:** CST (the iOS evidence set runs on CST; the CSH
  runs of `pub-01` and `find-01` are Android core-suite runs, 09 §4.5).
- **Screens:** those of the A + i flows (05 §19.2).
- **Sees:** the iOS evidence set (05 §19.2, A + i flows), dated, with the commit SHA, labelled "iOS simulator";
  iOS's own chrome (S0-22); text at 200 % (`a11y-01`).
- **Proves:** one codebase, Android and iOS; honest labelling of what was not run on a real iPhone.

## 5. The extras, one block each (flags OFF until each mini-gate)

### Extras index

| Scene   | Extra | Title                                              | Campus                | Brief rows                   | Maestro                                                                                | Live from            |
| ------- | ----- | -------------------------------------------------- | --------------------- | ---------------------------- | -------------------------------------------------------------------------------------- | -------------------- |
| DS-X1-1 | X1    | Photo and car                                      | CST                   | O-01, O-02, O-03, S-06       | `e1-01`                                                                                | B57, B58 (G-X1, B60) |
| DS-X2-1 | X2    | Traffic-aware times (only if spike S-TRF-1 passes) | CST                   | C-08, C-09, J-01             | app: `e2-04`, added by B66 only if S-TRF-1 passes (§9 OQ-DS-4); console: `config.spec` | B64, B66 (G-X2, B67) |
| DS-X3-1 | X3    | A fair share, shown                                | CST                   | O-00, J-07, J-08             | `e3-01`                                                                                | B70, B71 (G-X3, B73) |
| DS-X3-2 | X3    | Impact USJ                                         | CST                   | O-09, O-10, O-11, J-06       | app: `e3-01`, its Impact step added in B72 (§9 OQ-DS-4); console: `stats.spec`         | B72                  |
| DS-X4-1 | X4    | Ratings both ways, and reliability counts          | CST                   | O-04, O-05, J-01             | `e4-01`                                                                                | B75, B76 (G-X4, B77) |
| DS-X5-1 | X5    | Emergency                                          | CST                   | O-00, J-01, J-11             | `e5-01`                                                                                | B79 (G-X5, B80)      |
| DS-X6-1 | X6    | Top up and hold                                    | CST                   | O-00, F-07, F-08, J-08, C-09 | `e6-01`                                                                                | B83, B84             |
| DS-X6-2 | X6    | A late cancel at 50 %                              | CST                   | F-04, J-01, O-07             | `e6-02`; console: `wallet.spec`                                                        | B85, B87             |
| DS-X6-3 | X6    | Withdraw with a fresh sign-in                      | CST                   | O-00, S-01                   | `e6-03`                                                                                | B86 (G-X6, B88)      |
| DS-X7-1 | X7    | A saved ride, then instant booking                 | CST (from the campus) | F-11, J-09, J-02, O-00       | `e7-02`, `e7-03`                                                                       | B90, B91             |
| DS-X7-2 | X7    | The offline trip card                              | CST                   | J-01, J-02                   | `e7-01`                                                                                | B96 (G-X7, B97)      |

Fallback for every extra scene: its flow's video from the extra's mini-gate (each gate records a clip), then
screenshots. An extra that never ships is shown only as "designed, behind a flag, not enabled" in the deck (TD 11).
Each block is recorded after its own `demo:reset`, on the state its card names.

### DS-X1-1 · Photo and car

- **Who:** Karim, then Maya. **Campus:** CST Mar Roukoz.
- **State:** the seed (Karim owns V1, the Kia Picanto, §8.2 (4)); for the plate after booking, after DS-04.
- **Screens:** M44, M45, M46, M47, M35.
- **Sees:** Edit profile → Change photo → "Take a photo", "Choose from your photos", "Remove photo" (M45) → a CC0
  illustration, never a face (09 §4.6), cropped square, location data removed → Car → "My cars" (up to 3,
  S0-129): the Kia Picanto, "Default" → tap it → the form: make and model from the list (never typed fuel
  figures), year 2021, Grey, the sentinel `X` plate, "Only your booked passengers see the plate." → Save.
  Maya's person card for Karim: the picture and "Grey Kia Picanto" over "Plate shown once you are booked";
  after booking, the plate.
- **Proves:** profiles with a photo and vehicle details; the plate only for booked passengers.

### DS-X2-1 · Traffic-aware times (conditional)

- **Who:** Karim; the admin, Joseph Chahine, on the console, by name only (§9 OQ-DS-8). **Campus:** CST Mar Roukoz.
- **State:** `traffic.provider` set in staging; DS-07's trip.
- **Screens:** M36; C10, C02.
- **Sees:** with `traffic.provider` set in staging, the Start-trip ETA and "Running late · at CST about …" use the
  traffic hint ("Includes traffic", 05 M36); on the console, the traffic settings (C10) and the monthly quota
  tile (C02), amber from 80 %. With `none` (the default), the free OSRM estimate carries every time and this
  scene is a deck line only. No X2 frame is on the canvas yet (UD-READY item 4).
- **Proves:** a paid API is optional, capped, off by default and justified; the open-source estimate is always
  the fallback.

### DS-X3-1 · A fair share, shown

- **Who:** Karim, then Maya. **Campus:** CST Mar Roukoz.
- **State:** after DS-02 (Karim's Monday trip); Maya opens it before booking, so the amount is for 1 passenger.
- **Screens:** M19 (the share sheet), M26, M57.
- **Sees:** step 2 of Offer a ride: "$1.65 per seat" over "Drops as more join" → the sheet: "Suggested $1.65 with 1
  passenger. It drops as more join.", the field for the driver's amount (up to $1.65, at least $1.00), Free,
  "How is this calculated?", Done (S0-102). The board titles the sheet "Price per seat" and the field "Your price
  (up to $1.65)"; both break the banned-words rule (07 §8.3), so the built copy reads "Cost share per seat" and
  "Per seat (up to $1.65)" (§10 #21, §9). Maya, from
  the trip page: "How is this calculated?" (M57, S0-130): Distance 20.3 km; Fuel use, Kia Picanto 2021, 6.9 L /
  100 km (the board says 2019, §10 #5); Fuel price, the official table of 25 Sep 2026, 142,250 LBP/L (the board's
  source line "Official price, 25 Sep 2026" is banned; built as "Official fuel price, 25 Sep 2026", §10 #21);
  Peak-hour traffic, "Cars use more fuel in traffic", +14%;
  Shared by, "1 passenger, the driver counts ½", 1.5 shares; Per seat $1.65. When a second passenger books, the
  seat drops to $1.00 (04 §7.8 G1: 165 / 100 / 100 / 100 cents).
- **Proves:** cost sharing, not a fare; every number from the server and its dated source; the driver can only
  lower the amount.

### DS-X3-2 · Impact USJ

- **Who:** Maya; Lina Fares or Joseph Chahine on the console, by name only (§9 OQ-DS-8). **Campus:** CST Mar Roukoz.
- **State:** the seed (`impact_records` for the completed bookings, 02 §14.5).
- **Screens:** M15 and its Impact page (S0-130); C14 (its X3 Impact block).
- **Status:** not met yet, until the USJ totals exist.
- **Sees:** Profile → "Your impact": rides shared, km shared, CO₂ saved, fuel shared, then all of USJ this
  semester, "Estimated from each ride's distance and car." (S0-130); the console's Stats page with the Impact
  block (totals only, cells under 5 suppressed).
- **Proves:** the brief's environmental-impact example, computed and labelled honestly.

### DS-X4-1 · Ratings both ways, and reliability counts

- **Who:** Maya, Karim (the other side scripted in the flow). **Campus:** CST Mar Roukoz.
- **State:** after DS-07 (an arrival to rate); the seed's ratings (02 §14.4: Karim has 3 or more revealed); Léa's
  request on T1 (§8.1 (2)).
- **Screens:** M40, M48, M35, M49.
- **Sees:** after arrival, the wrap-up's "Rate Karim Haddad" (05 M40) → the full screen "How was your ride with
  Karim Haddad?" (the board says "with Karim?", §10 #19), the stars, "What went well?" Punctual · Safe driving ·
  Friendly · Clean car → Done (S0-131); nothing shows to Karim until he rates too (or 7 days pass); Karim's
  person card shows his average (after 3 ratings) and the counts. Karim opens Léa Azar's request → her person
  card shows **"✓ Verified" and "1 no-show" together**.
- **Proves:** rating the driver and the passenger, double-blind; reliability is counted, never acted on
  automatically; the mark is a milestone, not a score.

### DS-X5-1 · Emergency

- **Who:** Maya on trip day. **Campus:** CST Mar Roukoz.
- **State:** DS-07's trip, between T−60 and the wrap-up.
- **Screens:** M36, M50.
- **Sees:** the Emergency button on the trip-day map (the back button's shape, white, the red icon only, S0-113b)
  → "Emergency": Police 112, Red Cross 140, Civil
  Defence 125, Share trip details, "CoUSJ does not monitor trips. In danger, call 112." (S0-127) → 112 opens the
  phone's dialer (Android); Share trip details opens the share sheet with the driver's full name, the car, the
  plate, the pickup and the times; it works in airplane mode.
- **Proves:** safety one tap away, with no false promise of monitoring.

### DS-X6-1 · Top up and hold

- **Who:** Maya, then Karim. **Campus:** CST Mar Roukoz.
- **State:** after DS-02 (Karim's Monday trip) and before any top-up: Maya at US$0 (02 §14.4). It is the long form
  of DS-03's top-up.
- **Screens:** M51, M52, M53, M27, M29, M54.
- **Sees:** Wallet: "TEST MODE", balance $0.00 (test) → Top up: "TEST MODE · no real money", "How much?" $5 / $10
  / $20 → $20 → Continue → the MockWallet test page in the system browser (CoUSJ never asks for a card or account
  number) → back: "Completed", "+$20.00 (test)" (05 M53) → she requests Karim's Monday seat → Karim accepts → the
  wallet card: "$1.65 held for Monday's ride" (the board has no "(test)", §10 #22), balance $18.35 (test)
  (S0-132); Held amounts: "Held for Monday 07:20 with Karim Haddad · $1.65 (test)" (05 M54).
- **Proves:** an in-app wallet built and tested with fictitious money only; the seat is held at acceptance; no
  paid service and no real payment data.

### DS-X6-2 · A late cancel at 50 %

- **Who:** Maya; then the admin, Joseph Chahine, in the ledger explorer (by name only, §9 OQ-DS-8). **Campus:** CST Mar Roukoz.
- **State:** `e6-02`'s own setup (05 §19.2: the other side scripted): after a top-up, Maya is Karim's only
  passenger on a one-off trip departing in about 1 h, $1.65 held. Not on the live path's state: that trip would
  overlap DS-07's (03 §4.2 step 8).
- **Screens:** M26, M31, M55; C17.
- **Sees:** Maya cancels: the sheet with the TEST MODE strip, "Cancel your seat?", and "Departure is less than 2
  hours away, so a late cancellation fee of $0.80 (test) applies. Karim Haddad will be notified." (05 M31: 03 §2
  `floor_to_5` of 50 % × $1.65) → **Cancel my seat**; History shows the other $0.85 (test) back. The console's
  ledger explorer (C17) shows the journal, balanced.
- **Proves:** the cancellation rules are shown before confirming and applied exactly, in a balanced ledger.

### DS-X6-3 · Withdraw with a fresh sign-in

- **Who:** Karim. **Campus:** CST Mar Roukoz.
- **State:** the seed (« Test credit: US$20.00 (fictitious) » per member, 02 §14.4).
- **Screens:** M51, M56, M56b.
- **Sees:** Wallet → Withdraw → the USJ sign-in again (step-up) → the test provider page → "Completed".
- **Proves:** money leaves only after a fresh sign-in.

### DS-X7-1 · A saved ride, then instant booking

- **Who:** Rana Nassar, then Karim. **Campus:** CST Mar Roukoz, from the campus.
- **State:** no trip leaves CST on Wednesday between 12:30 and 13:30 towards Dbayeh exit, and Karim has nothing
  then (§8.2 (3)). Rana's seeded Wednesday 17:30 pin (02 §14.3) is not used, because Karim's seeded 17:30 return
  would match it.
- **Screens:** M22, M17, M23, M69 (Saved rides on M22), M16, M19, M20, M21; Rana's push; M23, M26, M27.
- **Sees:** Rana searches from CST on Wednesday, "Leave CST Mar Roukoz at 13:00", drop-off Dbayeh exit: "No driver
  matches yet …", "Alert me about new matches" → the ride saved under "Saved rides" (S0-91). Karim publishes
  Wednesday 13:00 from CST to Kaslik exit with **Instant booking** on ("Passengers book without waiting for
  you"). Rana's saved-ride push (S0-91) → the results → Karim's trip → **Book now** (05 M27) → booked without
  Karim doing anything.
- **Proves:** the app works for the member even when no driver fits yet; fewer taps for drivers who want it.

### DS-X7-2 · The offline trip card

- **Who:** Maya on Monday morning. **Campus:** CST Mar Roukoz.
- **State:** after DS-04 (Maya booked on Karim's Monday trip).
- **Screens:** M70, M42.
- **Sees:** airplane mode → the trip card still opens (pickup, time, Karim Haddad, the car); a message typed
  offline is delivered after reconnecting.
- **Proves:** the trip survives a bad signal on the road.

**X7 parts with no scene** (shown on request only; no 05 §19.2 flow): the group chat per trip (M71, S0-133),
per-type notification settings (M65), place-name search on the map (M17's X7 bar), and the operational metrics,
the X7 part of the console's Stats page (C14; its X3 Impact block is in DS-X3-2).

## 6. Clips (not scenes; they play inside the pitch)

| Clip  | Length  | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Brief rows                                                    | Made in          |
| ----- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------- |
| DS-01 | 20 s    | Sign-in and first run (§4)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | F-01, S-01, S-02, S-06, C-07, ADD-AUTH                        | B24, B111        |
| SEC   | 60–90 s | `security/demo-attacks.sh` against the local stack, each refusal printed: anonymous read, cross-member read, direct status write, self-granted role, a foreign live topic, an arrival event with a coordinate, a client-sent price, and attempts on ratings, statistics, place search and notification switches (08). The two wallet attacks (a forged or replayed event, a double-spend race) print NOT BUILT. Then the `pnpm security:all` summary, only from a run that passes | S-00, S-16, S-17, S-18, S-19, S-20, S-21, S-23, J-13, ADD-SEC | B111             |
| DEP   | 30 s    | The real-time rebuild on a fresh VM (the DG rehearsal), then the k6 morning-peak graph                                                                                                                                                                                                                                                                                                                                                                                            | L-02, L-03, J-04, J-05, S-04, ADD-DOC-DEPLOY, ADD-DOC-INST    | B108, B101, B111 |

## 7. Brief coverage

Every row of `docs/rcm.yaml` appears below.

| Rows                                                                                 | Where                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-01, L-10, F-00 (a working, demonstrable MVP; the demonstration; the six functions) | the whole live path, DS-02 to DS-08                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ADD-AUTH                                                                             | DS-01 (the demo identity page, §2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F-01 … F-12                                                                          | F-01 DS-01 · F-02 DS-02 · F-03 DS-09 · F-04 DS-09, DS-X6-2 · F-05 DS-03, DS-06 · F-06 DS-03 · F-07 DS-03, DS-X6-1 · F-08 DS-04, DS-X6-1 · F-09 DS-04 · F-10 DS-05 · F-11 DS-04, DS-07, DS-09, DS-X7-1 · F-12 DS-04                                                                                                                                                                                                                                                                                                                                                                                                                      |
| O-00 … O-13                                                                          | O-00 every extra block · O-01 DS-03, DS-X1-1 · O-02 DS-03, DS-04, DS-10, DS-X1-1 · O-03 DS-X1-1 · O-04, O-05 DS-X4-1 · O-06 DS-08 · O-07 DS-08, DS-10, DS-X6-2 · O-08 DS-11 · O-09 … O-11 DS-X3-2 · O-12 DS-02, DS-09 · O-13 DS-06 (and DS-08's Q&A tail)                                                                                                                                                                                                                                                                                                                                                                               |
| C-04, C-05, C-07                                                                     | C-04 the live path and DS-12 · C-05 DS-12 · C-07 DS-01                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| C-08, C-09                                                                           | C-08 DS-X2-1 · C-09 DS-X2-1, DS-X6-1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| S-00 … S-15                                                                          | S-00 the SEC clip, and every scene as a whole · S-01 DS-01, DS-X6-3 · S-02 DS-01 · S-03 DS-08 · S-04 DEP · S-05 DS-11 · S-06 DS-01, DS-11, DS-X1-1 · S-07 DS-11 · S-08 DS-03, DS-04 · S-09 DS-07 · S-10 DS-05, DS-08 · S-11 DS-03, DS-05 · S-12 DS-07, DS-11 · S-15 every scene (fictitious data, the `EnvRibbon`)                                                                                                                                                                                                                                                                                                                      |
| S-16 … S-21, S-23, J-13, ADD-SEC                                                     | the SEC clip                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| L-02, L-03, ADD-DOC-DEPLOY, ADD-DOC-INST                                             | the DEP clip                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| J-01 … J-11                                                                          | J-01 DS-07, DS-10, DS-X2-1, DS-X4-1, DS-X5-1, DS-X6-2, DS-X7-2 · J-02 DS-12, DS-X7-1, DS-X7-2 · J-03 DS-07 · J-04 DS-08's Q&A tail, DEP · J-05 DS-06, DEP · J-06 DS-X3-2 · J-07 DS-X3-1 · J-08 DS-X3-1, DS-X6-1 · J-09 DS-X7-1 · J-10 DS-05 · J-11 DS-X5-1                                                                                                                                                                                                                                                                                                                                                                              |
| Not shown in a demo                                                                  | C-01 … C-03 (the audience: personas on screen are students only, S0-18; teachers and PSG appear only in the seed, the console's role totals and the usability tests); C-06 (v1 has no member web app; the console is web, DS-08); C-10; S-13, S-14 (fictitious data for development and tests: the seed and fixtures, 02 §14, 09 §4.6); S-22 (the TD's security chapter); S-24 (the handover slide); L-04 … L-09; M-01 … M-11; H-01 … H-05; J-12; ADD-TECH, ADD-SEC-IP, ADD-SEC-WAF, ADD-SEC-DP, ADD-DOC, ADD-DOC-ARCH, ADD-DOC-CONF, ADD-DOC-ADMIN, ADD-DOC-MAINT, ADD-DOC-FEAT: the deck, the documents and the submission carry them |

## 8. The seed for these scenes (for B23 and B104)

The demo runs on 02 §14.3–§14.4 with the changes in §8.1 and the placements in §8.2. Each was taken as the
recommended option and is recorded for the Step 0 log (§9 OQ-DS-9); the 02 text they need is in
`design-fixes.md`. Every time is relative to the `demo:reset` instant (02 §14.2).

### 8.1 Rows the reset changes

1. **Karim's morning series S1** (02 §12.1; 02 §14.3 "series Mon–Fri 07:25 Kaslik → CST", at 07:20 since Sun 27 Dec 2026): weekdays Tuesday to
   Friday, Monday removed, so DS-02 can publish his Monday commute live without an overlap (03 §4.2 step 8).
   Maya's standing seat SB1 stays on S1. His 17:30 return series is unchanged. Counts unchanged.
2. **Léa Azar's pending request on T1** (Karim, to CST, 07:05, 02 §12.1; its day as in (5)), from Zouk Mosbeh:
   one of the 12 pending requests of 02 §14.4, beside Jad Tannous's RQ1. No other pending request is on any of Karim's trips,
   so DS-04's To answer holds exactly Maya (live), Léa and Jad.
3. **Karim's trip today**, for DS-07: one of the 16 one-off upcoming trips, Kaslik exit → CST Mar Roukoz,
   departing at reset + 8 min, promise departure + 55 min
   (past 02 §14.4's 20–40 min on purpose: DS-07 starts the car up to about 10 minutes after its departure, and the
   estimate with traffic, at most 42 min at the 1.80 factor of 04 §3.4, must not show "Running late"), 3 seats, with Maya Khoury's confirmed booking (one of the 18 upcoming confirmed),
   pickup Kaslik exit. The reset runs 10 to 15 minutes before the demo (`docs/runbooks/demo-reset.md`), so the trip has left by DS-07:
   Start trip is still offered on it (PR 756), and the arrival comes after the departure. The runbook says what Karim
   confirms if the arrival comes very early.
4. **Maya's past ride with a generated driver**, for DS-08: one of the 5 completed past trips that are not
   Karim's (02 §14.4 "8 completed (T0, T3 and T4 among them)"), to CST, 2 days ago, driven by a generated member
   (not the one of §8.2 (1)); Maya's completed booking on it is one of the 3 unnamed completed bookings, and its
   conversation is one of the 10, with an English template message from the driver asking for cash on top of
   the share. Counts unchanged.
5. **T1 and T2 never fall on a Monday, nor on the same day.** 02 §12.1 dates T1 "tomorrow 07:30" (07:05 in the demo seed, (6) below) and T2 "in two
   days 07:30". On a Sunday demo T1 would fall on the Monday that DS-02 publishes; on a Saturday demo T2 would,
   and the new series would then skip that Monday (`conflict_skip`, 03 §3.2), so DS-03 would find no Monday trip.
   The reset therefore dates T1 on the first day after the reset that is not a Monday, and T2 on the first such
   day after T1 (Saturday: Sunday and Tuesday; Sunday: Tuesday and Wednesday; any other day: unchanged). Any
   occurrence of Karim's series S1 or of his 17:30 return that overlaps T1, T2 or his trip today is a
   `conflict_skip` row, as materialisation would make it (03 §3.2; 03 §4.2 step 8), so no two of Karim's trips
   overlap, and neither do Maya's B1 on T1 and her standing seat SB1 on S1.

6. **The morning times fit the measured roads** (Sun 27 Dec 2026). Free-flow on staging's route server (graph
   20261226), Kaslik exit → CST: 1,339 s direct; via Zouk Mosbeh 264 + 1,330 s; via Jal el Dib 659 + 928 s; via
   both 264 + 650 + 928 s; from Ghazir via Kaslik exit 520 + 1,339 s. So Karim's Monday and S1 leave at 07:20
   (not 07:25), T1 at 07:05 (not 07:30) and the driver of §8.2 (1) at 07:15 (not 07:25); every promise is
   unchanged and each is met with at least 3 minutes to spare (`tools/seed/demo-times.test.ts`). The trip of (3),
   for DS-07, promises 55 min (not 50), so a late start at 1.80 still arrives in time.

### 8.2 Placements the seed must meet (rows 02 §14.4 already has)

1. The generated driver with no completed drive (02 §14.3, `find-01`) drives to CST next Monday, with a promise
   between 07:35 and 08:35 (±30 min of Maya's 08:05, 03 `match.time_window_min`) that his estimate with traffic
   meets, on a route that passes Kaslik exit (within the 3 km corridor and the 20-min detour, 03 §1.6), so DS-03's
   search lists him below Karim.
2. The CSH to-campus series of 02 §14.4 starts in Kesrouan and runs on Wednesdays, arriving at CSH around 08:00,
   so DS-06's Wednesday search from Kaslik exit returns it.
3. No trip leaves CST on Wednesday between 12:30 and 13:30 towards Dbayeh exit (DS-X7-1); Karim's Wednesday 07:20
   and 17:30 trips leave 13:00 clear by more than 30 min.
4. Karim's car V1: Kia Picanto 1.2 AT 2021 (02 §14.3), Grey (the boards disagree, §10 #5; most of them draw Grey),
   a sentinel `X` plate.
5. Karim's and Maya's Home point (S0-124b) is Kaslik exit, so M16's start and M22's pickup are pre-filled. Until
   02 defines that row, DS-02 takes one more tap (Recent).
6. Karim's `live_location@v2` consent is current: it already is (T0's live session, 02 §14.4; 03 §4.2 step 11).
7. Unchanged rules the scenes rely on: Maya at US$0 (02 §14.4); claims without faculty or campus (02 §14.2), so
   Yara's "About you" shows; sentinel `X` plates, initials avatars, `.test` e-mails (02 §14.2).
8. RP1 (02 §12.1: Maya's report on C1, her chat with Karim for T1, assigned to Lina Fares) stays in the seed. No
   scene opens it: DS-08 enters the queue from the Overview's open-reports row, and RP1, being assigned, is in
   review, not open (06 §9.2–§9.3).
9. T1's promise holds with Léa's and Jad's stops under the estimate with traffic (04 §3.4), so their DS-04 rows
   show no red late line (S0-109), as Maya's does not (DS-02).

## 9. Choices made (`OQ-DS-n`), each to be recorded as a Step 0 decision

The student's standing instruction is not to stop and ask: each question below was closed with the recommended
option (the one the sources support best, or the simplest that meets them). Each row is one decision for the
Step 0 log; the doc text it changes is in `design-fixes.md`.

| Id       | Question                                                                                                                                                                                                                                        | Choice                                                                                                                                                                                                                         | Why                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OQ-DS-1  | The scene ids `DS-nn` / `DS-Xn-m` and the flow tag `scene:DS-nn`?                                                                                                                                                                               | Yes                                                                                                                                                                                                                            | 09 §2.4 already defines the `scene:<demo scene id>` tag and names no id form; these are short and sort in scene order                                                                   |
| OQ-DS-2  | 09 §4.12 says every scene has a Maestro flow, but the console parts are Playwright specs (06 §13.3): `moderation.spec` (DS-08), `contests.spec` (DS-10), `config.spec` (DS-08's tail, DS-X2-1), `stats.spec` (DS-X3-2), `wallet.spec` (DS-X6-2) | `scene-coverage.ts` accepts a Playwright spec for a console part; each scene keeps a Maestro flow for its app part                                                                                                             | The console is web and 06 §13.3 tests it with Playwright; a Maestro flow cannot drive it                                                                                                |
| OQ-DS-3  | No 05 §19.2 flow asserts the passenger-side marks: Maya ✓ and Léa ✓ on M13 (DS-04), Léa's card with the mark and Jad's without (DS-10)                                                                                                          | Add the assertions to `req-01`                                                                                                                                                                                                 | `req-01` already opens M13 and M29, the two screens these marks are on; no new flow id                                                                                                  |
| OQ-DS-4  | DS-X2-1's and DS-X3-2's app halves have no Maestro flow (X2 lost its flows to `day-03` … `day-05`, S0-58; Impact has none)                                                                                                                      | DS-X3-2: `e3-01` gains an Impact step in B72 (Profile → Your impact). DS-X2-1: B66 adds `e2-04` (`e2/traffic-hint.yaml`) only if S-TRF-1 passes; while `traffic.provider` is `none` the scene is a deck line and needs no flow | Extending the X3 flow is the smallest change; X2 has no screens (S0-134) and may never ship; `e2-04` does not reuse the retired `e2-01` … `e2-03`                                       |
| OQ-DS-5  | Second campus: 09 §4.5 runs `pub-01` and `find-01` for CST and CSH (`CAMPUS_CODE`, 09 OQ-10); 05 §19.2's `pub-01` still names "fixture CSM"                                                                                                     | CSH (09 OQ-10 closed); DS-06 maps to `find-01`'s CSH run; `pub-01` takes `CAMPUS_CODE` (never a hard-coded campus); `find-03` keeps CST and CSM for its separation check                                                       | 09 OQ-10's own default and 09 §4.5                                                                                                                                                      |
| OQ-DS-6  | Maya's pickup: 02 §14.3 puts her and Karim's start both at « Kaslik exit », so "adds … min" reads about zero and DS-07 shows no approach to her pickup; the boards use a pickup along the route (Jal el Dib)                                    | Keep 02 §14.3                                                                                                                                                                                                                  | The higher source; moving her pin changes the seed and the timing                                                                                                                       |
| OQ-DS-7  | DS-01 live, or a 20-second clip in the pitch?                                                                                                                                                                                                   | A clip in the pitch                                                                                                                                                                                                            | Live needs the phone signed out of Yara's account and into Maya's before DS-03 (about 15 s more) inside a 5-minute demo                                                                 |
| OQ-DS-8  | 02 §14.3 allows only the student personas in demo scenes; 02 DQ-10 lets console mock-ups show the staff by name only. A console part of a scene needs a signed-in staff member                                                                  | DQ-10 answered with its own default: staff by name only, no affiliation, on console screens only (never on app screens); Lina Fares (moderator) for DS-08 and DS-10, Joseph Chahine (admin) for DS-X2-1 and DS-X6-2            | DQ-10's own default (02 DQ-10); it keeps the seed's staff as 02 §14.3 names them and changes no seed row; no staff member reaches an app screen                                         |
| OQ-DS-9  | The seed changes of §8.1 and the placements of §8.2                                                                                                                                                                                             | All taken as written                                                                                                                                                                                                           | Each is the smallest change that makes a scene possible on 02 §14 (§8)                                                                                                                  |
| OQ-DS-10 | Karim's car colour, which the boards draw both ways (§10 #5)                                                                                                                                                                                    | Grey                                                                                                                                                                                                                           | 8 boards draw a grey Kia Picanto (S1-People, S2-Cards, S3-MapSheet, S3-Messages, S3-States, Screen-M11, Screen-M23, Screen-M26), 3 a white one (S11-Profile, S12-Cars, S13-Users)       |
| OQ-DS-11 | The copy for the banned "price" strings (§10 #21)                                                                                                                                                                                               | "Cost share per seat" (sheet title), "Per seat (up to $1.65)" (field), "Official fuel price, 25 Sep 2026" (receipt source line)                                                                                                | 07 §8.2 names the amount a "cost share"; "fuel price" is the one allowed use of the word (07 §8.3)                                                                                      |
| OQ-DS-12 | Karim's Monday promise                                                                                                                                                                                                                          | 08:05, not the boards' 07:55                                                                                                                                                                                                   | DS-02: the default ETA model puts his arrival at about 08:01 (leaving 07:20), so 07:55 would mark every request late; 08:05 is 45 min after 07:20, past 02 §14.4's 20–40 min on purpose |

## 10. Conflicts found while drafting

Canvas against the docs, and docs against docs. None is fixed here (read-only); each says what should win. Every
doc fix is one line of `design-fixes.md`; every board fix waits for that board's redraw.

| #   | Where                                                                                                                                                                                                                                                                                                                                                                                                                    | What disagrees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Should win                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Canvas S13-Console, S13-Campuses                                                                                                                                                                                                                                                                                                                                                                                         | "CSH Huvelin" and "CSS Social Sciences" (code CFDSS); the seed has CSH = Humanities, Ras El Nabaa, and CFDSS = Huvelin with alias CSS (02 §14.1); the app board S6-WhereTo already says "CSH Humanities", "Beirut, Ras El Nabaa"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | S0-30 (the `campuses` table) and 02 §14.1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2   | Canvas S13-*                                                                                                                                                                                                                                                                                                                                                                                                             | Staff "Nadine Sfeir" (moderator), "Elie Khoury" (admin), "Karine Saad", and members "Fadi Nassar", "Joe Rizk", "Lea Haddad", "Karim Azar"; 02 §14.3 names Lina Fares and Joseph Chahine (by name only, DQ-10) and the demo-facing students                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | S0-18 with 02 §14.3 / DQ-10 (no later S0-id renames them)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 3   | Canvas S13-Reports, S13-Users                                                                                                                                                                                                                                                                                                                                                                                            | The decisions drawn target Karim: the Decide panel's "Warn Karim" on the harassment report, and "Suspend Karim for 7 days" on his member page. 02 §14.4: "The warn targets a generated member, never Karim or Maya", and Tarek Daher is the suspended persona. The report itself (Maya about Karim, from the chat) is not a conflict: it is the fixture RP1 (02 §12.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 02 §14.4 (the identity rules, S0-34 … S0-38); the demo warns a generated member (DS-08)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 4   | Canvas S1-People (and its Emergency share text), S12-Cars, S13-Users                                                                                                                                                                                                                                                                                                                                                     | Plates "B 123456" and "M 482913"; the seed rule is sentinel `X` plates                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 02 §14.2 and the repo `CLAUDE.md` (no S0-id covers plates)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 5   | Canvas S7-Seats, S7-Published, S8-TripPage; S12-Cars, S12-Price; S1, S2, S3 and Screen boards; S11-Profile, S13-Users                                                                                                                                                                                                                                                                                                    | Karim's car: "Toyota Yaris · Grey" as his default (S7-Seats, S7-Published, S8-TripPage); "Kia Picanto 2019" (S12-Cars, S12-Price); colour "Grey" (S1-People, S2-Cards, S3-MapSheet, S3-Messages, S3-States, the Screen boards) against "White" (S11-Profile, S12-Cars, S13-Users). 02 §14.3: Kia Picanto 1.2 AT 2021, no colour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 02 §14.3 for model and year; S0-129 allows a second car but not as his default; the colour is Grey (§8.2 (4), §9 OQ-DS-10)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 6   | Canvas S1-People; 05 M35 Shows and Accept                                                                                                                                                                                                                                                                                                                                                                                | The person card "Drives this trip every Mon · Wed · Fri"; since S0-101 a weekly trip is one weekday (S8-TripPage: "every Monday")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | S0-101                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | Canvas S11-Privacy                                                                                                                                                                                                                                                                                                                                                                                                       | Still draws "Settle these first"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | S0-143 (already recorded: redrawn before B43)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 8   | 05 §19.2 `auth-02`                                                                                                                                                                                                                                                                                                                                                                                                       | Lands on M04, retired                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | S0-74 (back to M02 with the refusal box)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 9   | 05 §19.2 `auth-01`                                                                                                                                                                                                                                                                                                                                                                                                       | No "About you" page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | S0-141                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 10  | 05 §19.2 `home-01`                                                                                                                                                                                                                                                                                                                                                                                                       | "a recent campus opens M22 with it chosen" from Home                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | S0-85 (no recent campuses on Home's card) and S0-90 (a campus tapped on Home's map opens the trip step)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 11  | 05 §19.2 `pub-02`                                                                                                                                                                                                                                                                                                                                                                                                        | "Mon/Wed/Fri 07:30" in one series                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | S0-101                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 12  | 05 §19.2 `priv-03`                                                                                                                                                                                                                                                                                                                                                                                                       | "blockers listed; Continue disabled"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | S0-143                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 13  | 02 §14.3                                                                                                                                                                                                                                                                                                                                                                                                                 | Karim's "series Mon–Fri 07:25 … and 17:30 back" cannot be made in the app since S0-101 (the server still accepts a set)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | S0-101 for what the demo shows; §8.1 (1) only removes Monday                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 14  | 09 §4.5 vs 05 §19.2 `pub-01`                                                                                                                                                                                                                                                                                                                                                                                             | 09 runs `pub-01` and `find-01` for CST and CSH through `CAMPUS_CODE` (OQ-10); `pub-01`'s row still says "fixture CSM"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | No S0-id; 09 §4.5's "never a hard-coded name" (OQ-DS-5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 15  | 05 §19.2 `chat-01`                                                                                                                                                                                                                                                                                                                                                                                                       | Asserts a quick reply without saying it runs on trip day; quick replies show only on trip day                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | S0-120                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 16  | 05 §19.2 `pin-01`; 05 M17 A11y and Accept                                                                                                                                                                                                                                                                                                                                                                                | "pin placed by tap + nudge + common spot"; the nudge buttons on the screen-reader path                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | S0-92 (no nudge buttons). Used by DS-11 and DS-12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 17  | 05 §19.2 `notif-01`; 05 M43 Shows                                                                                                                                                                                                                                                                                                                                                                                        | "mark all read clears the badge"; **Mark all as read**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | S0-121 (no "Mark all as read"; opening the inbox clears the count). Used by DS-04                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 18  | 05 §19.2 `map-01`                                                                                                                                                                                                                                                                                                                                                                                                        | "by the expand/collapse button only"; the button "in the top-end corner of the handle row"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | S0-93 (no chevron; the handle is the button). Used by DS-03, DS-07, DS-12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 19  | Canvas S6-Detail, S8-Changes, S8-TripPage, S9-Day, S9-NoShow, S9-Arrival, S11-Safety, S12-Ratings; the copy in the rule texts of S0-110 ("Message Karim" on its board), S0-111, S0-115, S0-116, S0-127, S0-131; 05 M39 (S0-115's amendment: "Maya can contest within 24 h.", "Report that Karim didn't come?", "Karim can contest within 24 h.") and 05 M62 (S0-127's amendment: the template "Also block <first name>") | The given name alone in app copy: "Expires at 07:10 if Karim doesn't answer.", "Karim changed Monday's trip", "Message Karim", "Maya can contest within 24 h.", "Report that Karim didn't come?", "Karim can contest within 24 h.", "Your $1.65 (test) goes to Karim at 09:12", "Rate Karim", "Also block Karim", "Karim isn't told who reported.", "How was your ride with Karim?". Against them: APP-CONCEPT §2 "What others see" (the full name inside ride contexts: search results, requests and invites, the trip page, chat; only the map chips and the stop list shorten it), S0-34, and 07 §8.2 (the given name alone under Never). 05 M32, M40 and M48 already have the full name: "Karim Haddad changed Monday's trip", "goes to Karim Haddad", "Rate Karim Haddad", "How was your trip with Karim Haddad?" | APP-CONCEPT §2, which outranks every design text, the S0 log included. The later S0 rows chose layouts and carry sample copy; none of them says it changes S0-34 or 07 §8.2. The scenes quote the full name; 05 M39 and M62 are amended (`design-fixes.md`), and one Step 0 decision records that the given-name samples of those S0 rows and boards read with the full name. Outside the scenes: the console's "Warn Karim" (S0-136) is not a ride context, and DS-08 quotes it as "Warn …"; S0-122b's message push titled with the sender's first name (05 §11) is a push, not one of APP-CONCEPT's ride contexts, and no scene shows it |
| 20  | Canvas S6-Detail; 05 M27 (S0-95 amendment)                                                                                                                                                                                                                                                                                                                                                                               | The request sheet's line "Expires at 07:10 if Karim doesn't answer."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | S0-109 ("requests and invites show no deadline"); S0-109 left section 6's deadlines to the student, who dropped the strip's in S0-110; this line is the one left. DS-03 does not show it                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 21  | Canvas S7-Seats, S12-Price; S0-102's text; 05 M19                                                                                                                                                                                                                                                                                                                                                                        | "Price per seat", "Your price (up to $1.65)" (the driver's sheet), "Official price, 25 Sep 2026" (the receipt's source line under "Fuel price"). 07 §8.3's CI check bans `\bprices?\b` except in "fuel price" and "electricity price", and 07 §12.6 item 8 needs that check clean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 07 §8.3. Built as "Cost share per seat", "Per seat (up to $1.65)" and "Official fuel price, 25 Sep 2026" (§9 OQ-DS-11; 05 M19, 09 and the B71 step text in `design-fixes.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 22  | Canvas S12-Wallet                                                                                                                                                                                                                                                                                                                                                                                                        | Amounts without "(test)": "Balance $18.35", "+$20.00", "−$1.65", "$1.65 held for Monday's ride", "Withdraw $16.70"; 05 M53 and M54 already read "+$20.00 (test)" and "$1.65 (test)"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | S0-5 (05 §4.3, 06 `MoneyText`, 08 W-4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 23  | 02 §14.3 (Students row)                                                                                                                                                                                                                                                                                                                                                                                                  | "about a third set no faculty (S0-20: optional)"; S0-124b made the faculty and the campus required, and first run cannot finish without them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | S0-124b for every onboarded persona (a not-onboarded one, like Yara, has none)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 24  | 05 M36's body vs S0-113b                                                                                                                                                                                                                                                                                                                                                                                                 | Not a conflict between decisions: S0-113b (the same day as S0-113) removed the "Sharing with 2 passengers" badge from the map and gave Emergency the back button's shape, white with no edge, and the S9-Day board draws that. 05 M36's S0-113 amendment and its Driver actions still carry the pill and the "persistent … bar", and its Emergency keeps "a red edge"                                                                                                                                                                                                                                                                                                                                                                                                                                                  | S0-113b. DS-07 shows no badge and DS-07 and DS-X5-1 describe the button as S0-113b does; 05 M36 is amended (`design-fixes.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 25  | 02 §14.3 vs 02 DQ-10                                                                                                                                                                                                                                                                                                                                                                                                     | Demo scenes use only the student personas; console mock-ups may show the staff by name only. A console part of a scene falls between the two                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | DQ-10's own default, taken (§9 OQ-DS-8): staff by name only, on console screens only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## 11. New names proposed

Scene ids `DS-01` … `DS-12`, `DS-X1-1` … `DS-X7-2`; the Maestro tag value `scene:<scene id>` (09 §2.4 already
defines the tag); the choices `OQ-DS-1` … `OQ-DS-12` (§9). The seed items of §8 are numbered inside this file only
(§8.1 (1) … (5), §8.2 (1) … (9)); they are not ids. One Maestro flow id is proposed, for 05 §19.2 to own: `e2-04`
(`e2/traffic-hint.yaml`), only if X2 ships (§9 OQ-DS-4). No table, column, RPC or setting is added.
