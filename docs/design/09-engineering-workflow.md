# CoUSJ design, section 09: engineering workflow, quality, testing, CI/CD, repo and docs

| | |
|---|---|
| Status | Design v1 for Step 0, written Sun 27 Sep 2026, before any code |
| Campus update, Fri 2 Oct 2026 | Version 1 covers every USJ campus (index S0-30); no member role is shown (S0-19); faculty is optional (S0-20); screenshots show students only and copy says "USJ community" (S0-18); map style D (S0-21). Changed here: §2.6 banned words; §4.5 campus coverage of the E2E flows; §4.6 demo dataset and route fixtures; §4.7 golden routes, RU-HOL, RU-LATE, the new RU-CAMP; §4.8 the R4 campus sweep; §5.4 `routing-smoke` and §5.9 the OSRM cache (the full graph); §8 the repo `CLAUDE.md`; §9.2 TD chapter 16 and the demo script; §9.3 UG screenshots; B00, B11, B14, B23, B24, B26, B28, B30, B32, B44, B47 (now multi-campus hardening), B48, B55, B65, B104, B112; §10.10 the campus answers; Open questions OQ-10, OQ-11; New names |
| Campus update fixes, Fri 2 Oct 2026 | Verifier fixes, live parts only: every extra X1–X7 is at F2 inside B00 (S0-26; 07 UI-12, §12.6 item 4), so each Phase 4 design pass is now a re-check (§10.1, B00, B56, B61, B68, B81); the new Home and map flows are scheduled (`home-01` in B30, `find-03` in B30 and B32, `map-01` per screen in B27, B30, B31, B32, B38; B30 builds M11 in layout A, B25 only the tab shells); 03's T-CAMP-10 (B36, B37, B47) and T-ONB-1 (B24, B30, B32) are scheduled; B44 follows the one campus-closing rule (06 §9.7 = 02 DQ-7: `campus_in_use`, `last_active_campus`). No new name |
| Identity rules, Fri 2 Oct 2026 (S0-34..S0-37) | The full name in ride contexts, "Maya K." only on the map chips and the stop list (index S0-34); the earned "✓ Verified" mark, derived at read time and carried as the boolean `verified`, replaces "USJ verified" on every member (S0-35); the faculty on the person card only (S0-36); the member role stored for console totals only (S0-37). Changed here: §4.6 the demo dataset; §8 the repo `CLAUDE.md` (app rules); §9.2 the demo script; §10.1 forward references (02's `private.is_verified`: a stub from B26, the full rule in B40); B26, B30, B40 (the mark goes live: 03's T-VER cases and `find-01`'s Verified check), B41, B43, B65, B75 (the later T-VER parts), B95, B104; New names. Cross-check of the same day: §4.3's personas line points to 02 §12.1's fixture rows for the Verified mark (T3, T4, B3, B4, RE1) |
| Verified as a milestone, Fri 2 Oct 2026 (S0-38) | The student's clarification of S0-35 (index S0-38): "✓ Verified" is a milestone, shown once a member has completed one ride or one drive in which at least one passenger rode, and kept for good (no-shows, late cancellations, late arrivals, reports and sanctions never remove it); it is stored once as `profiles.verified_at` (02 §5.5; written only by `private.mark_verified`), set by the first qualifying completion and never cleared; members get only the boolean `verified`, staff may see the date. Changed here, live parts only: §4.3 the personas line (Léa Azar now shows the mark); §4.6 the demo dataset; §8 the repo `CLAUDE.md` (app rules); §9.2 the demo script; §10.1 forward references (the `private.is_verified` case withdrawn); B26, B30 (they read the column), **B38 (the mark goes live: the completion transitions set it; 03's T-VER cases and `find-01`'s Verified check)**, B40 (reports and sanctions leave it), B41 (the staff-only date), B42 (a contest resolved to `completed` sets it), B43, B65, B75 (the pseudonymisation job, a late-arrival mark and a rating leave it), B104; New names. The identity-rules line above is left as written |
| Section 2, Fri 2 Oct 2026 (S0-40..S0-43) | Foundations refresh and map style (07 owns them; index S0-40 to S0-43): app text in the phones' own fonts (SF Pro on iOS, Roboto on Android) and Inter ExtraBold only for brand moments, calm screens with a colourful map, the navy route with a white casing, the X2 live car. Changed here, font items only: AT-3 (the brand swap can replace only the brand font). No new name |
| Addendum, Wed 7 Oct 2026 (ADD-AUTH, ADD-TECH, ADD-SEC, ADD-DOC) | USJ's four further instructions (`00-brief-addendum-2026-10-07.md`) rank with the brief (Precedence); the gap check's eight actions (`design/addendum-2026-10-07-gap-check.md`) are folded into the steps, plus one lettered insert, **B50a, the WAF compatibility lane** (§10.7). The documentation instruction asks for complete technical and functional documentation so that CoUSJ can be taken over, deployed and operated (architecture, installation, configuration, administration, maintenance, deployment procedures, every feature). Changed here: A3 (the licence allow-list with `security/licence-exceptions.yaml`); §2.2 (the `docs/` tree); §3.6 (FS, AG, CR and runbook rows); §4.8 and §4.14 (one ZAP cadence: weekly, and before gates and release tags); §4.13 (k6 and the WAF); §5.1 and §5.4 (the weekly `waf-lane`); §9.1 (the addendum rows, the new deliverables); §9.2 (the docs index, FS, AG, CR, the DG split 06a–06c and chapters 05 (the STI checklist), 08 (builds without EAS or Codemagic, the push switch), 14 (behind USJ's WAF) and 15 (operations and maintenance), TD chapters 04 (the PostgreSQL requirements) and 15 (the register), CONTRIBUTING, the `docs/design/` banner, the IG on Ubuntu and the Docker Desktop wording, SD annexes I and J); §9.3; §9.4 (the French parts, `fs-coverage`); §9.5; §10.1 (the fold, `BUILD-STEPS.md` §10); B01, B07, B08, B16, B50a (new), B51, B52, B99, B100, B109, B114; §10.3 AT-1 (fired, with its time box) and AT-4; OQ-6; New names. Working assumption until USJ answers e-mail 2 (`email-el-bitar-2.md`, question 4): English full text with French summaries, Markdown in the repository, exported to PDF |
| Cards and live location in the core, Thu 8 Oct 2026 (S0-58) | The student's decisions of index S0-58: the driver's live position is shared with the trip's booked passengers from Start trip until the trip ends, in the core, as a condition of offering rides in both directions, with no Stop button during a trip; positions are still never stored. Arrival detection at the campus geofence and the late-arrival marks are core too; the refunds stay with X6; X2 shrinks to the traffic provider. `features.live_location` stays as the core privacy kill switch, ON from B38a: the one stated exception to "Core never branches on flags". The card changes of S0-58 (the pickup range, the status line, no "≈") are 05's and 07's; this section schedules them. Changed here: §0 item 10; §2.6 the location code-path guard; §3.4 and §3.6 (live location and arrival are core); §4.7 RU-LATE (the mark in B38c, the money in X6); §9.2 FS-14 and FS-27; §10.1 (the lettered inserts, the one core flag, no mini hallway test for X2; X2 has no `features.*` flag, `traffic.provider` instead); §10.2 (the G-X2 pass rule); the repo `CLAUDE.md` rules of §8 (every extra except X2 behind its flag); new cards **B38a Live sessions and sharing**, **B38b Live ETAs and the pickup range** and **B38c Arrival detection and late-arrival marks** (lettered inserts after B38, like B50a; B62, B63 and B65 stay as "moved" stubs); B39 (depends on B38c), B43 (the live-location switch), B45 (the live switch, late-arrival contests, the campus geofence and the arrival rule groups, from B66), B47, B48 (G-C takes the live gate items of B67), B50 (LIVE and ARR in the core pentest subset), B50a (a real live broadcast through the WAF); X2's heading and B61, B64, B66, B67 (traffic only); B99; §10.10; §10.11; New names. The Maestro flows `e2-01`, `e2-02` and `e2-03` become the core flows `day-03`, `day-04` and `day-05` (05 owns the ids). Earlier lines are left as written |
| Trip card details, Fri 9 Oct 2026 (S0-63) | The student's amendment of index S0-63 (Step 0 section 3, raised while reviewing the S3-Shell board; not a new sub-section): a time range is written with an en dash and a thin space (U+2009) on each side, "07:39 – 07:43", by one helper (05 §4.3, `lib/time.ts`; Hermes has no `Intl` `formatRange`), kept on one line and read "between 07:39 and 07:43" as before, for every time range the app shows (it amends S0-58's "no spaces"); the TripCard's seats chip "2 left" takes a fixed place at the end of the driver row, 12 dp before the chevron (it amends S0-58's "right after the name"). The card changes are 05's and 07's; this section schedules their checks. Changed here: B30 and B38b (dated bullets under their "Done when"). No new step and no new name. **Open:** the one-line mechanism (a word joiner U+2060 after each thin space, or the line's `numberOfLines={1}`; U+2009 alone allows a line break, UAX #14 class BA), settled in B30 with 07's design step D4; part of the same point, how the range behaves at the largest text sizes (iPhone AX5, where `tripTime` is 56 pt and the range, about 393 px, cannot fit even on a line of its own in about 333 pt of card; Android 200 %): B30's one-line check (11) covers the sizes where the range fits (index S0-63 (5) (c)). Earlier lines are left as written |
| Trip card arrival label, Sat 10 Oct 2026 (S0-64) | The student's amendment of index S0-64 (Step 0 section 3, raised while reviewing the trip card; not a new sub-section), chosen on the S3-CardArrival board, **A1 "Arrives by" above the time**: on the passenger's to-campus TripCard (M23's results, M11's next ride) the first line's end no longer reads "by 07:55"; the time "07:55" sits under a small label "Arrives by" in the caption role (iOS Caption 1 12/16, Android `bodySmall` 12/16 400), the secondary grey, right-aligned above the time, which keeps its role, size and navy and stays on the range's baseline. The number is unchanged: the driver's promise (`latest_arrival_at`). Screen readers read the end as one phrase, "arrives by 07:55". Only the card's first line changes: the M26 and M36 peek line ("07:39 – 07:43 pickup · by 07:55", Step 0 section 3 sub-section B, the map sheet), the map chips, the status lines and the driver's views keep their text. The card change is 05's and 07's; this section schedules its checks. Changed here: B30 and B38b (dated bullets). No new step and no new name here; B30's checks use 05's new i18n key `trip.arrivesBy` (05 §13.3). **Open:** at the largest text sizes (iPhone AX5, Android 200 %) the S3-CardArrival board draws no card, but the Foundations-Type board draws "Arrives by" above "07:55" on its own line at the start of the card, start-aligned (B30); whether the pair stays right-aligned once the line stacks joins B30's one-line open point (11); the M23 card's full spoken sentence is open (B30 (14)). Earlier lines are left as written |
| Trip card first line, Sat 10 Oct 2026 (S0-65) | The student's amendment of index S0-65 (Step 0 section 3, raised while reviewing the trip card after S0-64; not a new sub-section), chosen on the S3-ArrivalFit board, **F3 "Both ends labelled"**, after the student saw an empty strip above the pickup range ("extra space at the top, not visually pleasing"): on the passenger's to-campus TripCard (M23's results, M11's next ride) the first line is two rows, the labels "Pickup" at the start and "Arrives by" at the end on one line (the caption role, iOS Caption 1 12/16, Android `bodySmall` 12/16 400, the secondary grey), and under them the range "07:39 – 07:43" and the promise's time "07:55" on one baseline, so the space under the card's top edge is the same on both sides; the first line is 44 tall at the default size (the 16 label line over the 28 range line). The word "pickup" no longer follows the range on the card. The number is unchanged: the driver's promise (`latest_arrival_at`); "Arrives by" and the spoken end "arrives by 07:55" stay. Only the card's first line changes: the M26 and M36 peek line ("07:39 – 07:43 pickup · by 07:55", Step 0 section 3 sub-section B, the map sheet), the map chips, the status lines and the driver's views keep their text. The card change is 05's and 07's; this section schedules its checks. Changed here: B30 and B38b (dated bullets). No new step and no new name here. **Open:** the i18n key of the "Pickup" label (05 §13.3 names none) and which string the card's range uses without its word (05's S0-65 note); the M23 card's full spoken sentence (B30 (14)); at the large text sizes (iPhone AX2, Android 200 %, iPhone AX5) the card stacks, as the Foundations-Type board's standing rule says, "Pickup" over the range, then "Arrives by" over the time, start-aligned (the board draws it so, with nothing past the card's edge; B30); at AX5 the range itself may still break after the dash (S0-63's open one-line point), and whether the end pair goes back to the end side there stays open (D4 or the build); both join B30's one-line open point (11). Earlier lines are left as written |
| Map sheet and bottom bar, Sat 10 Oct 2026 (S0-66) | The student's decision of index S0-66 (Step 0 section 3 "Shell and components", sub-section B of six; section 3 is now 2 of 6 settled, A by S0-62 and B by S0-66, S0-63 to S0-65 being amendments), chosen on the S3-MapSheet board for the five map screens (M17, M23, M26, M28, M36): **S1 "One white slab"** (the sheet and the ActionBar under it the same white, #FFFFFF, with a 1 dp #DCDCE6 line between them; the bar above the sheet in z-order on the map screens, the sheet's content scrolling under it; the bar 104 dp on Android with the 24 dp gesture area, 102 pt on the iPhone with the 34 pt home indicator; it amends 07 §5.1's "sticky, elevation.level2" bar on the map screens; on the iPhone our own opaque `@gorhom/bottom-sheet` sheet, not iOS 26's floating glass sheet), **P2 "The card's two rows"** (the passenger's to-campus peek, M26 and M36 before the pickup, opens with the TripCard's first line, "Pickup" and "Arrives by" over "07:39 – 07:43" and "07:55" on one baseline, no longer "07:39 – 07:43 pickup · by 07:55"; the 48 dp expand/collapse chevron moves to the top-end corner of the handle row on all five screens: Material 3's drag handle, 32 × 4 dp in a 48 dp row, on Android; the system grabber with a 48 pt chevron row on the iPhone) and **H1 "Fitted peek"** (the peek ends under the driver row, 152 on both phones for the passenger's to-campus peek; half with the sheet's top at mid-screen, Android 400 of 800 and iPhone 426 of 852; full under the back button and the attribution, Android 120 and iPhone 150; the bar below the sheet at every height; the four MapControls above the attribution, hidden at full). The sheet and the bar are 05's and 07's; this section schedules their checks. Changed here: B05, B27, B30, B31, B32, B38 and B38b (dated bullets), and pointers in B30's S0-64 and S0-65 bullets. No new step and no new name. **Open:** the chevron's visible label and accessible name (05 §4.9 gives "Show more" / "Show less" with the names "Expand details" / "Collapse details"; 07 gives "Show more"); M26's button label ("Request a seat" in 05, "Request seat" on the S0-60 board and in 07 §5.1's example); where M26's date and campus and its banners go without a top bar; Emergency's place (section 9); a token for the sheet's upward shadow; the form of the other peek lines (the driver's, the from-campus line, M36 after the pickup); the ActionBar on the screens without a map (07's design step D4); for D4 and B27, the `@gorhom/bottom-sheet` settings (`enableDynamicSizing` off so the snap points stay three; the bar as the sheet's footer, or outside it with `bottomInset`; accessibility actions on the handle). Earlier lines are left as written |
| Dialogs, messages and banners, Sat 10 Oct 2026 (S0-67) | The student's decision of index S0-67 (Step 0 section 3 "Shell and components", sub-section C of six; section 3 is now 3 of 6 settled, A by S0-62, B by S0-66, C by S0-67): a confirmation with a consequence is a sheet from the bottom (07 §5.10 `ConfirmSheet`); the TEST MODE banner, the late cancellation notice and a trip's state share one strip style (07 §5.9 `StatusStrip`); a trip's state on the map screens sits in the sheet (05 M26); the late fee example is $0.80 (03 §2's round-down; it read $0.83). Amended here: B05, B31, B36. |
| Form fields and pickers, Sat 10 Oct 2026 (S0-68) | The student's decision of index S0-68 (Step 0 section 3 "Shell and components", sub-section D of six; section 3 is now 4 of 6 settled, A by S0-62, B by S0-66, C by S0-67, D by S0-68): M16 and M22 choose the campus, the direction and the point in one `RouteCard` with a swap button (07 §5.2), so `DirectionToggle` is not built; typed fields stay outlined (`AppTextField`). Amended here: B05, B28, B30. |
| Chips, badges and list rows, Sat 10 Oct 2026 (S0-69) | The student's decision of index S0-69 (Step 0 section 3 "Shell and components", sub-section E of six; section 3 is now 5 of 6 settled, A by S0-62, B by S0-66, C by S0-67, D by S0-68, E by S0-69): the Trips list (M12) is rows grouped by day (07 §5.5 `TripRow`) in one list, Upcoming then Past, with no segmented switch; Requests (M13) the same with three sections; a state is an icon and a coloured word, no pill (07 §5.7 `StatusChip`). Amended here: B05, B33, B36. |
| Loading, errors and offline, Sat 10 Oct 2026 (S0-70) | The student's decision of index S0-70 (Step 0 section 3 "Shell and components", sub-section F, the last of six; all six are now settled, A by S0-62, B by S0-66, C by S0-67, D by S0-68, E by S0-69, F by S0-70; the section waits for the student's lock): offline is a grey `StatusStrip` (07 §5.9) with 05's text and no Retry, in the sheet on map screens; a failed list is centred like the empty state, or a red `StatusStrip` with "Try again" above earlier data (07 §5.11); the skeleton tones are the tokens' (`#E6E7EE` → `#F3F4F8`). Amended here: B05. |
| Review changes and section 3 locked, Sat 10 Oct 2026 (S0-71, S0-72) | The student's review of the E and F boards (index S0-71): on M12 each trip is its own white card (radius 16; 8 between the cards of one day), and its state sits in a footer under a 1 dp `#ECECF2` line, centred, as S0-69's icon and coloured word; the secondary text is two lines, the time ("Pickup 07:39 – 07:43", "Leaves 17:30") over the person ("Karim Haddad ✓") or the passengers ("2 passengers, 1 seat left"), 4 apart, so no "·" is left hanging at a line's end; the error strip over earlier data reads only "Couldn't refresh." with "Try again" at its end, in the secondary size (14/20 on Android, 15/20 on the iPhone, semibold) with a 20 icon, larger than the other strips' 12/16, since it is one short line in a 48 dp strip. Then the student locked section 3 (index S0-72); its rules change only through a dated amendment. Amended here: B05. |
| Launch and sign-in, Sun 11 Oct 2026 (S0-73) | The student's decision of index S0-73 (Step 0 section 4 "Sign-in and onboarding", sub-section A of four): back from the USJ Microsoft page, M03 is a white "Signing you in…" screen like the splash (its spinner the one exception to "spinners only inside buttons"); M04 is a plain page in the empty state's form with "Try another account"; M02's cancel and offline states as drawn. Amended here: B08. |
| Sign-in refused on the welcome, Sun 11 Oct 2026 (S0-74) | The student's change to S0-73 (index S0-74): there is no M04; a refused account (`not_eligible`, `access_denied`) lands on M02 with the red error strip between the headline and the button (S0-75), 05 §4.4's generic text, and the sign-in button restarts SSO with `prompt=select_account`. Amended here: B08. |
| The sign-in page without the map, Sun 11 Oct 2026 (S0-75) | The student's change (index S0-75, a dated amendment to S0-59): M02 is a white page in the student's layout (USJ's logo centred in the upper middle, the headline, the sign-in button with "Only USJ members can see and offer rides." straight under it; the links alone at the bottom); the welcome map picture is not shipped. Amended here: B08. |
| The refusal text, the sign-in links and navy links, Sun 11 Oct 2026 (S0-76) | Index S0-76: the refused box says only "This account can't use CoUSJ."; the sign-in links read "Privacy notice · Community charter · Help" in navy; tokens v1.10 makes `ext.link` navy `#232C69`, so every link and text button is navy (teal stays good news, the Verified check and the pickup pin). Amended here: B05, B08. |
| The first-run steps, Sun 11 Oct 2026 (S0-77) | Index S0-77 (section 4, sub-section B): first run is two top-aligned steps with a two-segment bar, the charter (M06, whose button "I'm 18 or older and accept the charter" also records the 18+ attestation) and notifications (M07); M05 is not built. Amended here: B24. |
| The first-run page, Sun 11 Oct 2026 (S0-78) | Index S0-78 (round 2 of section 4 sub-section B, replacing S0-77): first run is one page (M06): the terms in a scrolling box, the tick boxes "I accept the terms and conditions" and "I'm 18 or older", Continue (records both legal documents and the 18+ attestation) and Sign out; M07 is no longer a first-run page (its sheet comes at the first request or publish). Amended here: B24. |
| The driver attestation, Sun 11 Oct 2026 (S0-79) | Index S0-79 (section 4, sub-section C): M08 is a page in the first-run page's pattern, the same from Profile and from "Offer a ride"; once attested, "You can offer rides" and an outlined red Withdraw. Amended here: B24. |
| No Driving page once attested, Sun 11 Oct 2026 (S0-80) | Index S0-80: once attested there is no Driving page; Profile's Driving row shows "You can offer rides" and opens a `ConfirmSheet` to withdraw ("Stop offering rides?", Withdraw / Keep offering rides; disabled with "Cancel your upcoming trips first." while the member has upcoming trips as a driver). Amended here: B24. |
| No Driving setting at all, Sun 11 Oct 2026 (S0-81) | Index S0-81 (replaces S0-80): no Driving row in Profile and no Withdraw; M08 opens only at the first "Offer a ride" (and when the attestation's text version changes); `withdraw_driver_attestation` is not built. Amended here: B24. |
| The blocked screens, Sun 11 Oct 2026 (S0-82) | Index S0-82 (section 4, sub-section D): update required, maintenance and "can't reach CoUSJ" keep the splash (the logo, the sentence, the button; Emergency X5 at the bottom of M10); a suspended or closed account (M09) is a page in the first-run pattern with three rows and Sign out. Amended here: B08, B24. |
| Section 4 locked, Sun 11 Oct 2026 (S0-83) | Index S0-83: the student locked section 4, "Sign-in and onboarding" (S0-73 to S0-82). B08 and B24 build M01–M10 as amended by those entries; later changes come as dated amendments. |
| Home's card at rest, Mon 12 Oct 2026 (S0-84) | Index S0-84 (section 5, sub-section A): the `WhereToCard` is rows (the "Where to?" pill, up to three recent-campus rows, a line, "Offer a ride" as a row), attached above the tab bar as one white slab. Amended here: B30. |
| No recent campuses on Home, Mon 12 Oct 2026 (S0-85) | Index S0-85: Home's card at rest holds only the "Where to?" pill and the "Offer a ride" row; the recent campuses show first on M22. Amended here: B30. |
| The next ride on Home, Mon 12 Oct 2026 (S0-86) | Index S0-86 (section 5, sub-section B): the next ride within 7 days sits on top of Home's card as the `TripCard` in an outlined box (no seats chip on a booked ride; from T−60 the status line and a tonal Open trip day). Amended here: B30. |
| Needs your attention and no More, Mon 12 Oct 2026 (S0-87) | Index S0-87 (section 5, sub-section C): what waits shows as an info `StatusStrip` without its bottom line at the top of Home's card; no More/Less; the passenger request pins move to M13 Sent, Impact to Profile, Saved searches to M22. Amended here: B30, B33. |
| Home's states, Mon 12 Oct 2026 (S0-88) | Index S0-88 (section 5, sub-section D): after first run, Home opens once with the "How CoUSJ works" sheet (three steps, "Got it" the only way out); offline, the neutral `StatusStrip` without its bottom line heads the card; loading is the next ride's skeleton. Amended here: B24, B30. |
| Section 5 locked, Mon 12 Oct 2026 (S0-89) | Index S0-89: the student locked section 5, "Home" (S0-84 to S0-88). B24 and B30 build M11 as amended by those entries; later changes come as dated amendments. |
| "Where to?", Mon 12 Oct 2026 (S0-90) | Index S0-90 (section 6, sub-section A): M22 is a full page (search, Recent, Saved searches X7, All campuses with areas), then the trip step of S0-68; the weekly choice is one "Every week" switch on the chosen day. Amended here: B30. |
| "Saved rides", Mon 12 Oct 2026 (S0-91) | Index S0-91: X7's saved searches are labelled "Saved rides" in the app (M22 header, M69 title, the push); internal names stay. Amended here: the X7 step. |
| The pickup point, Mon 12 Oct 2026 (S0-92) | Index S0-92 (section 6, sub-section B): M17 has no nudge buttons; the privacy tip opens the first 3 times then becomes a row, and for pickups says searchers see only an approximate spot; 08 V-9's `visibility.stops_before_acceptance` defaults to `snapped`. Amended here: B27, B30. |
| No chevron on the map sheets, Mon 12 Oct 2026 (S0-93) | Index S0-93 (amends S0-66): the map sheets have no expand chevron; the handle is a 48 dp button that steps the height and announces it. Amended here: B27. |
| The results, Mon 12 Oct 2026 (S0-94) | Index S0-94 (section 6, sub-section C): M23's rows are the TripCard alone (no RouteSketch), the list has no ranking line; peek and S-EMPTY as 05. Amended here: B30. |
| Trip detail and the request, Tue 13 Oct 2026 (S0-95) | Index S0-95 (section 6, sub-section D): before acceptance, stops are shifted 250 m areas (≥ 100 m when close, merged when overlapping) drawn as `StopArea`; "Request a seat" is a sheet over M26. Amended here: B30, B31. |
| Posting a ride request, Tue 13 Oct 2026 (S0-96) | Index S0-96 (section 6, sub-section E): drivers see request pins as areas with the name (08 V-3 amended); M24 is a short sheet over M23 (title, trip, note, Post); M25 a map screen with the invites. Amended here: B32. |
| My ride request, Tue 13 Oct 2026 (S0-97) | Index S0-97: M25 is the map with a sheet: title, status pill, the trip with a dotted connector, invites as trip cards with Review, Remove my request as red text in the bar. Amended here: B32. |
| Section 6 locked, Tue 13 Oct 2026 (S0-98) | Index S0-98: the student locked section 6, "Find a ride" (S0-90 to S0-97). B27, B30, B31 and B32 build M17 and M22–M27 as amended by those entries; later changes come as dated amendments. |
| No "My ride request" screen, Tue 13 Oct 2026 (S0-99) | Index S0-99 (amends locked section 6): M25 is retired; the active request is a card in Requests → Sent with Remove my request; invites in To answer; after posting, a snackbar. Amended here: B32, B33. |
| The route step and the driver's start, Tue 13 Oct 2026 (S0-100) | Index S0-100 (section 7, A): M16 holds the route and the time (M18 merged, 3 publish steps, no "Day" caption); the driver's point stays exact; `DepartureMarker` 28 dp; the driver's `PinPlacer` and tip. Amended here: B27, B28. |
| The time and the weekly repeat, Tue 13 Oct 2026 (S0-101) | Index S0-101 (section 7, B): one weekday per weekly trip (the "Every week" switch under the times, "Every Monday · holidays are skipped"); no `WeekdayPicker`; no standing hints, errors under their field only. Amended here: B28, B29. |
| Seats, car and price, Tue 13 Oct 2026 (S0-102) | Index S0-102 (section 7, C): M19 its own page, step 2 of 3 (seats, car, price, instant booking rows), then M20; the price row opens a short sheet. Amended here: B28, B57, B71, B90. |
| After Publish, Tue 13 Oct 2026 (S0-103) | Index S0-103 (section 7, D): M21 is the Published page (teal check, trip line, Find passengers now, Add the return trip, Done) with S0-78's notifications sheet the first time; M38 a sheet over M20 at the first Publish. Amended here: B28, B38a. |
| Find passengers, Thu 15 Oct 2026 (S0-104) | Index S0-104 (section 7, E): M28 with taupe request badges and time chips, rows with an amber late pill, Invite in the bar sending at once (a confirmation sheet only for a late risk), no invite note. Amended here: B32. |
| Section 7 locked, Thu 15 Oct 2026 (S0-105) | Index S0-105: the student locked section 7, "Offer a ride" (S0-100 to S0-104). B27, B28, B29, B32, B38a, B57, B71 and B90 build M16–M21, M28 and M38 as amended by those entries; later changes come as dated amendments. |
| Weekly trips on the Trips tab, Thu 15 Oct 2026 (S0-106) | Index S0-106 (section 8, A): no Repeating section on M12; a weekly trip or seat is its next day's card with an "Every {{weekday}}" line; no My ride requests section. Amended here: B36, B37. |
| The Requests tab, Thu 15 Oct 2026 (S0-107) | Index S0-107 (section 8, B): To answer rows open M29 (no inline Decline / Review); a late risk is the card's amber footer strip; the Sent cards with Remove my request / Withdraw in red text. Amended here: B33. |
| Accept or decline, Thu 15 Oct 2026 (S0-108) | Index S0-108 (section 8, C): M29 on the map with the new route dashed, Decline and Accept side by side in the bar, the late risk confirmed in a sheet. Amended here: B33. |
| No deadlines on requests; the late warning in red, Thu 15 Oct 2026 (S0-109) | Index S0-109: no expiry time on request and invite UI (How CoUSJ works says they expire); a late risk is a red text line with `clock-alert-outline`, no amber. Amended here: B30, B32, B33. |
| The trip page, Thu 15 Oct 2026 (S0-110) | Index S0-110 (section 8, D): M26 for driver and booked passenger with Edit trip / Cancel as rows at the sheet's foot, no weekly row, the main action in the bar; M35 as drawn; "Request pending" with no time. Amended here: B31, B36. |
| Changes and weekly trips, Thu 15 Oct 2026 (S0-111) | Index S0-111 (section 8, E): M33/M34 retired; M30 and M31 carry the scope choice (this day / every Monday); M32 a sheet. Amended here: B36, B37. |
| Section 8 locked, Thu 15 Oct 2026 (S0-112) | Index S0-112: the student locked section 8, "Requests and trips" (S0-106 to S0-111b). B31–B37 build M12, M13, M26, M29–M32 and M35 as amended by those entries; M33 and M34 are retired; later changes come as dated amendments. |
| The trip-day screen, Fri 16 Oct 2026 (S0-113) | Index S0-113 (section 9, A): M36's driver peek is the next stop with I'm here and Absent (no On board button); Emergency is a red pill on the map. Amended here: B38. |
| Navigate, Fri 16 Oct 2026 (S0-114) | Index S0-114 (section 9, B): M37's chooser only the first time, then Navigate opens the remembered app; no checkbox. Amended here: B38. |
| No-shows, Fri 16 Oct 2026 (S0-115) | Index S0-115 (section 9, C): the M39 sheets carry the title and one short line. Amended here: B38. |
| Arrival and contest, Fri 16 Oct 2026 (S0-116) | Index S0-116 (section 9, D): M40 and M41 are sheets over the trip. Amended here: B38, B38c. |
| Section 9 locked, Fri 16 Oct 2026 (S0-117) | Index S0-117: the student locked section 9, "Trip day" (S0-113 to S0-116). B38, B38a–c build M36–M41 as amended by those entries; later changes come as dated amendments. |
| The Chats tab, Fri 16 Oct 2026 (S0-119) | Index S0-119 (section 10, A): M14 rows are two lines (name and time, last message), Active then Past; the empty line "A chat opens when a ride is booked." |
| A conversation, Fri 16 Oct 2026 (S0-120) | Index S0-120 (section 10, B): M42's top bar carries the trip line; the quick-reply chips render only from T−60 until arrival. |
| The notifications inbox, Fri 16 Oct 2026 (S0-121) | Index S0-121 (section 10, C): M43 marks all read on open (no button); rows: title line, description with the time at its end, the unread dot at the right edge. |
| Push notifications, Fri 16 Oct 2026 (S0-122) | Index S0-122 (section 10, D): the push title names the kind, the body the trip's day and time; `notify-dispatch` renders the key with `{title_kind, day, time, role}`; no names, places, amounts or message text. |
| Message pushes, Fri 16 Oct 2026 (S0-122b) | Index S0-122b: `message.new` pushes carry the sender's first name and the message text (the one exception to the generic rule); the other pushes stay as S0-122. |
| Section 10 locked, Fri 16 Oct 2026 (S0-123) | Index S0-123: the student locked section 10, "Chat and notifications" (S0-119 to S0-122b). M42, M43 and the push contract (05 §11) are built as amended by those entries; later changes come as dated amendments. |
| The Profile tab and Edit profile, Fri 16 Oct 2026 (S0-124) | Index S0-124 (section 11, A): M15 centred header and grouped rows; M44 locks the name and shows the USJ e-mail, faculty and campus by dropdown; adds `profiles.home_campus_id` (02) and the member's own `email` to `get_my_profile()`. |
| Faculty and campus required; Home and Car, Fri 16 Oct 2026 (S0-124b) | Index S0-124b: first run requires faculty and campus (IdP prefill when available); M44 adds Home and Car presets; a private home-point row (02). |
| Settings and Help, Fri 16 Oct 2026 (S0-125) | Index S0-125 (section 11, B): M64 in two groups without Help, Legal and Sign out (adds the Navigation app row); M67 FAQ first, Contact support in a bottom bar. |
| The Privacy centre, Fri 16 Oct 2026 (S0-126) | Index S0-126 (section 11, C): M58 rows only; M61 one page with the typed e-mail; conversations read-only at trip + 7 days (03 §3.15, was 24 h). |
| Report, block, emergency, Fri 16 Oct 2026 (S0-127) | Index S0-127 (section 11, D): M62 as two sheets; M50 white call cards with red accents; M63 sheet as 05. |
| Section 11 locked, Fri 16 Oct 2026 (S0-128) | Index S0-128: the student locked section 11 (S0-124 to S0-127). M15, M44, M50, M58–M64, M67 are built as amended by those entries; later changes come as dated amendments. |
| Photo and car (X1), Fri 16 Oct 2026 (S0-129) | Index S0-129 (section 12, A): M46 up to 3 cars, opened from Edit profile's Car row; M47 one page. |
| Price and Impact USJ (X3), Fri 16 Oct 2026 (S0-130) | Index S0-130 (section 12, B): M57 as a receipt sheet; Profile's Your impact row and page. |
| Ratings (X4), Fri 16 Oct 2026 (S0-131) | Index S0-131 (section 12, C): M48 full screen with icon tiles; M49 summary card, tiles, reliability rows. |
| Wallet (X6), Fri 16 Oct 2026 (S0-132) | Index S0-132 (section 12, D): M51 navy balance card, round actions, entries by week; M52 three amount tiles. |
| Comforts (X7), Fri 16 Oct 2026 (S0-133) | Index S0-133 (section 12, E): M71 group chat per trip kept; M17 place search as a floating bar on the map. |
| Section 12 locked, Fri 16 Oct 2026 (S0-134) | Index S0-134: the student locked section 12 (S0-129 to S0-133). The X1, X3, X4, X6, X7 screens are built as amended by those entries; later changes come as dated amendments. |
| The console shell and Overview, Fri 16 Oct 2026 (S0-135) | Index S0-135 (section 13, A): the console sidebar as 06 §8.1; C02 Overview as a "needs you" list plus the campuses table. |
| Console reports and contests, Fri 16 Oct 2026 (S0-136) | Index S0-136 (section 13, B): C03/C04 detail in two columns with a sticky Decide panel. |
| Console users and staff, Fri 16 Oct 2026 (S0-137) | Index S0-137 (section 13, C): C05 detail in two columns with the Decide panel. |
| Console campuses, calendar, rules, Fri 16 Oct 2026 (S0-138) | Index S0-138 (section 13, D): C07 campus form with a read-only map preview (console CSP gains the tile host). |
| Console audit log, pricing, cars, wallet, Fri 16 Oct 2026 (S0-139) | Index S0-139 (section 13, E): fuel prices auto-approved after the hard checks (no queue); only `category_fallback` flags a car; C13 list and Decide panel. |
| Section 13 locked, Fri 16 Oct 2026 (S0-140) | Index S0-140: the student locked section 13 (S0-135 to S0-139); Step 0 (UI design) is complete: every build step uses the locked boards and the amendments. |
| First run's About you page, Fri 16 Oct 2026 (S0-141) | Index S0-141: first run adds "About you" (faculty, campus dropdowns; skipped when the USJ sign-in gave both) after the terms page. |
| Old drawings, Fri 16 Oct 2026 (S0-142) | Index S0-142: drawings only (28 dp start marker in the map images; no "Day" caption on M22); no rule changed. |
| Account deletion always startable, Fri 16 Oct 2026 (S0-143) | Index S0-143: M61's Delete is never disabled by blockers; what settles on its own schedules the deletion, with the expected date and a confirmation; M61 redrawn before B43 (open points listed there). |
| Build-plan notes, Fri 16 Oct 2026 (S0-144) | Index S0-144: research 13's skills placed at B02 (user-scope plugin), B04 and B05 (vendored skills); research 13's build facts (B04, B25, B27, B49), the store and OWASP gaps (B04, B06, B38a, B43, B48, B50, B51, B106) and the read-only references (B45, B106, B108, B113) folded into those steps; the Play stop-control decision at B38a. |
| Two tracks, Sat 17 Oct 2026 (S0-145) | Index S0-145: B01–B04 start now; UD-READY (and the rest of B00) is finished alongside and signed before B05; UI-12 reads "before B05". **Amended Tue 10 Nov 2026 (S0-164):** "B05" here reads "B05b" since B05 is split: B05a, the token package, starts before the signature (Claude's decision, confirmed by the student on Wed 11 Nov 2026). |
| Two-model reviews, Sat 17 Oct 2026 (S0-146) | Index S0-146: Claude's code review and a Codex second review on every PR (plus the security review and cross-checks when security-critical); every finding proven by a test or command; at most two rounds; the student only clicks merge. |
| No brand fallback, Sat 17 Oct 2026 (S0-147) | Index S0-147: U3 icon and USJ's French logo on the splash in every build from B04, redrawn as SVG; logo files in the repo with a trademark line in NOTICE; AT-3 fired; e-mail 2's question 6 removed. |
| Claude merges after the checks, Sat 17 Oct 2026 (S0-148) | Index S0-148: Claude squash-merges a PR once both review rounds are clean, every finding is proven and fixed or recorded, `pnpm verify` (and `ci-ok` from B02) is green; deploys, releases and tags stay the student's. |
| The lean step loop, Tue 10 Nov 2026 (S0-163) | Index S0-163 (the student: "we need to push forward … why have we been stuck in PR hell … I want quality over fast or quantity", then "Yes, adjusted plan"): each step keeps its evidence in a step record, `evidence/steps/<step id, lower case>/record.md`; the PR is opened last, not as a draft, with a short body; the merge is unchanged from S0-148: by hand, once the rule is met; no auto-merge *Amended Wed 9 Dec 2026: auto-merge is now allowed on safe PRs only, see §2.9 and decisions-log.* (the labeler's result is checked against the record before any merge, and a step that needs a lane that runs only on GitHub is merged only once that lane is green); pass 2 is one review round by default, and two when the step is security-critical (§3.4) or round 1 changed code; Dependabot opens no PR for a routine update (its security updates, which exist in practice for the npm lockfiles only, still open theirs), and routine updates are taken in one grouped pass before each gate; a planted-failure proof is a test or a local run, never a PR of its own; a split follows a natural seam. Unchanged: one PR per step, done only once it is merged; tests first; `pnpm verify` and every CI check; `ci-ok`; the squash merge; the hard rules. Changed here: §0 items 2 and 3; §1.2; §1.3; §2.2; §2.4; §2.8; §2.9; §2.10 (the short PR template and the step record template); §2.11; §3.1; §3.2 (C1, C2, D1, D3, X3, F2 to F4, G2, H1, H2, I1); §3.3; §3.4; §4.2; §4.3; §4.14; §5.2; §8 (the repo `CLAUDE.md`); §9.5; §10.1; §10.2; B10; New names. Earlier lines are left as written |
| Precedence | `00-brief-verbatim.md` and its addendum `00-brief-addendum-2026-10-07.md` (added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > the other design sections for their own subject > this section > `research/*` and `PLAN.md` v4 (reference only; PLAN's week and hour structure is superseded: the student works daily through ordered steps, with no timeline) |
| Owns | The repository and its conventions, the Definition of Done (the quality rule as a checklist), the testing strategy per layer, the CI/CD pipelines, release and versioning, the repo `CLAUDE.md`, the documentation deliverables as code, and **the master step sequence** from Step 0 to submission |
| Follows | **01** architecture for environments, hosts, app identifiers, secrets and deploy mechanics; **02** data model for table names and the seed design; **03** domain logic for RPC behaviour, settings keys, error codes and time rules; **04** for matching, routing and the pricing golden values; **05** mobile app for build profiles, Maestro flow IDs and the device matrix; **06** console for its tests and build steps; **07** UI design system for tokens, the UD-READY gate and the design process; **08** security for the persona matrix, the security tool list, the dossier outline and the pentest plan. Where two of them disagree, the Open questions at the end say which one this section follows |
| Legend | **[V]** verified at the cited source (URLs in §11) · **[I]** inferred · **[U]** unknown, settled in the step that first depends on it |
| Naming | Build steps are **B00 … B114**, one monotonic sequence (§10). Extras are **X1 … X7**, the tags of sections 02–08 (the integration pass replaced this file's "E" tags; `design/BUILD-STEPS.md` is the reconciled step list). Answer-triggered steps are **AT-1 … AT-7** (renamed from TR-n by the integration pass, because section 03 uses TR-n for trip transitions). Other sections' step IDs (ARCH-n, MOB-nn, CON-n, R-/M-/C-/L-/A-/T-/V-/P-/I-n, 07's D1–D13) are the ingredients of these steps and are cited in each step card |
| Process, Tue 15 Dec 2026 | This section is background on process: where it differs from `CLAUDE.md` on process, `CLAUDE.md` wins, and its safety parts still apply. The merge rule is `CLAUDE.md`'s "Landing a pull request" (it replaced step 10); the copy of `CLAUDE.md` kept below is historical. The repository is public. |

---

## 0. What this section decides

1. **One public GitHub monorepo `cousj` at `C:\dev\cousj`**, outside the home-directory git repo; pnpm workspaces, Node 24 LTS, TypeScript ~6.0 (the Expo SDK 57 template's pin), Apache-2.0.
2. **One step = one PR.** Claude writes the tests first, then the code, runs the full local regression and opens the PR with the real output. The student checks it on the phone and merges (squash). Claude never merges and never pushes to `main`: a ruleset, a pre-push hook and Claude Code deny rules enforce it independently. *Amended Tue 10 Nov 2026 (S0-163): still one step = one PR. The real output goes in the step record (§2.10), and the PR is opened last, once passes 1 to 4 are done locally. Claude merges since S0-148 (§2.9).* *Amended since 9 Dec 2026: Claude merges every PR itself under `CLAUDE.md` step 10.*
3. **The quality rule is a Definition of Done checklist** (§3) run through a pass loop (build → self-review → verify → document), repeated until every item is ticked with evidence. A PR stays a draft until then. *Amended Tue 10 Nov 2026 (S0-163): no PR is opened as a draft. The items are ticked in the step record, and the PR is opened only when the record is complete.*
4. **Tests per layer:** Vitest (pure TypeScript, console, integration), Jest via `jest-expo` + React Native Testing Library (mobile), pgTAP through `supabase test db` with the basejump helpers (schema, the persona matrix, RPCs, jobs), Deno tests (Edge Functions), Maestro (Android emulator and phone; iOS simulator), Playwright + axe (console), k6 (load).
5. **The RLS matrix is generated from `security/rls-matrix.yaml`** (format and personas owned by 08 §7); coverage checks fail CI when a table, function or topic is missing from it.
6. **Golden values** (pricing from 04 §7.8, ETA from 04 §3.8, impact from 04 §8.3, and the time rules below) live in data files generated into pgTAP, so the pitch numbers are the numbers the database computes.
7. **CI on GitHub Actions** with one required check, `ci-ok`, that aggregates `static`, `unit` and `db`; a nightly Android E2E lane on a KVM emulator against staging; a weekly compatibility lane and `compose-smoke`; an **iOS simulator lane on Codemagic** (250 free macOS minutes a month) with an EAS + `macos-26` fallback. Every Action is pinned by commit SHA.
8. **Environments follow section 01:** local → CI → **staging (the self-hosted Docker Compose stack on one free host, the same as production; 01 AR-2)** → production at USJ. Promotion is a merged migration plus a deploy the student approves.
9. **Docs as code:** the brief's deliverables plus the security dossier are Markdown in `docs/`, partly generated (ERD, RPC catalogue, RLS matrix, data inventory, settings, licences, screenshots), kept current by blocking gates, and built to PDF.
10. **The step sequence** (§10): B00 design (the UD-READY gate included) → B01–B22 foundations → B23–B48 core (with the lettered inserts B38a–B38c since S0-58) → B49–B55 core quality gate → B56–B97 extras X1 … X7, strictly one at a time, each opened by a design pass (a re-check of its F2 boards, all drawn in Step 0, S0-26) and closed by a mini-gate → B98–B114 polish, deliverables and submission on **Thu 14 Jan 2027** (hard deadline **Mon 18 Jan 2027, 13:00 Beirut**).

---

## 1. Principles and roles

### 1.1 The quality rule, as mechanics

APP-CONCEPT §1: *"Everything is built sequentially and surgically, in as many passes as needed. A step is done only when all of this holds: it is at full quality; the regression suite is green; compatibility is checked (Android and iOS, older phones, small screens); security is checked; its docs are updated."*

| Words in the rule | Mechanism in this section |
|---|---|
| sequentially | The step sequence (§10) is a strict order. A step starts only when the previous one is merged and its DoD is complete. The only exceptions are the answer-triggered steps AT-1 … AT-7, inserted at a step boundary (§10.3). *Amended Thu 12 Nov 2026 (audit, B01b; S0-166, the student's decision of Wed 11 Nov 2026, "full, never will change, just keep working at night all day, in parallel"):* a step may start out of the cards' order where its dependencies allow, in a parallel lane (its own git worktree and step branch), one heavy local job at a time; B18 was the first under it (decisions log, Wed 11 Nov 2026); B08a, B09, B05b and B06 also started out of order, and B07 had merged before B05 and B06 with no decision recorded (whether S0-166 covers it is the student's call). Each such start names S0-166 in its record; the merge rules (S0-148, S0-163) are unchanged. *Amended Mon 16 Nov 2026 (B01b realign; the student's decision of Mon 16 Nov 2026, in the chat; decisions log):* the step order is flexible, based on the project and the scope decided, and work runs in parallel as much as possible when the parallel pieces do not interfere with each other (different files, and the one shared local database used by one lane at a time). CLAUDE.md step 1 says the same. The merge rules are still unchanged |
| surgically | A PR touches only what its step needs (DoD A2). A refactor found on the way becomes its own step, inserted with the student's approval before the step that needs it |
| in as many passes as needed | The pass loop (§3.1). A failed check sends the PR back to pass 1 or 2; nothing is waived silently |
| full quality | The DoD checklist (§3.2): every item ticked with evidence, or N/A with a written reason |
| regression suite green | §4.8: the required PR checks, the latest nightly, and for native-affecting steps the weekly lane |
| compatibility checked | §4.9: the device matrix in three tiers (every UI PR, weekly and native-affecting steps, gates) |
| security checked | §4.14 and §3.4; the step's row of section 08 §23 |
| docs updated | §3.6 (what doc changes with what code) and §9.4 (the blocking docs gates) |

### 1.2 Who does what

| Activity | Claude Code | The student |
|---|---|---|
| Step start | Reads the step card (§10), opens the step issue, asks one to four scope questions only if the card leaves something open | Answers; approves inserting a new step if one is needed |
| Tests | Writes them first and shows them failing | Decides every cell of `security/rls-matrix.yaml` for new tables (Claude drafts) |
| Code | Implements until the tests pass; keeps the diff surgical | — |
| Verification | Runs `pnpm verify` and the device checks it can run (emulator, Maestro on the PC); pastes the real output | Checks the build on the borrowed Android phone; runs the TalkBack pass on changed screens |
| Security-critical PRs (§3.4) | Runs `/security-review`, explains each policy, grant and transition. *Amended S0-146: plus a Codex cross-check of every finding* | ~~Reads every policy, RPC and money transition line by line with Claude, and records it in the PR~~ *Amended S0-146 (Sat 17 Oct 2026): no line-by-line session; the student clicks merge* *Amended since 9 Dec 2026: Claude merges per `CLAUDE.md` step 10; since Tue 15 Dec 2026 per its "Landing a pull request".* |
| Docs | Drafts every doc change in the same PR | Edits for voice and accuracy; signs off what the jury reads |
| Merge, tags, releases, deploys | Never. Prepares release notes, checklists and version-bump PRs. *Amended S0-148: merges (squash) once every check is done* *Amended since 9 Dec 2026: Claude merges per `CLAUDE.md` step 10; since Tue 15 Dec 2026 per its "Landing a pull request".* | ~~Merges (squash),~~ creates tags, approves deploy and release workflows |
| Secrets, `.env`, accounts, sign-ups, payments, e-mails | Never creates, reads or edits a secret value; names variables only; drafts e-mails | Does all of them |
| Outside people | — | Organises the hallway, usability and stranger tests |

**Amended Sat 17 Oct 2026 (S0-146, the student: "i wont do any manual review for prs, you will do that surgically … we cant tolerate imperfections so double check eveerything", then "Claude + Codex, every PR (Recommended)" and "Yes, install it (Recommended)"):** the student no longer reads PRs. **Pass 2 on every PR is a two-model review:** Claude's `/code-review high` on the diff, and a second, independent review by Codex (OpenAI's CLI `@openai/codex`, pinned, on the student's ChatGPT login, read-only; its Windows sandbox runs no commands, so it gets the diff and the design sections in its prompt). **Security-critical PRs (§3.4)** also get Claude's `/security-review`, and each finding of either model is cross-checked by the other. **Every finding is proven before it changes code:** a failing test or a real command output; one nobody can demonstrate is recorded as "not reproduced" with the attempt, and the two models agreeing is never evidence. **At most two review rounds** per PR (round 2: both models on the fixed diff); anything still disputed goes to the student as one line with both positions and the evidence. **The student's part per PR** is to click "Squash and merge" once the PR says ready (Claude never merges, §2.9 and the deny rules); the line-by-line session of §3.4 is replaced by the security review and the cross-check, recorded in the PR. **Phone checks:** Claude drives the borrowed phone over USB (adb, Maestro, screenshots); the student plugs it in. **Open:** the TalkBack listening pass (DoD X3) needs a person's ear; Claude runs the automated accessibility checks (roles, names, focus order from the accessibility tree) and asks the student when a listening pass is due. This table's "Checks the build on the borrowed Android phone; runs the TalkBack pass" and "Reads every policy … line by line" now read as above. *Amended since 9 Dec 2026: the student no longer clicks "Squash and merge"; Claude merges every PR itself under `CLAUDE.md` step 10.*

**Amended Tue 3 Nov 2026 (S0-162, the student: "i dont have acess to codex anymore"):** wherever this section and the checklists say Codex, read an independent Claude reviewer: one that did not write the change and is given only the diff, the design and the rules (a subagent, or a council whose every finding another agent tries to refute).

**Amended Tue 10 Nov 2026 (S0-163, the student: "we need to push forward … why have we been stuck in PR hell … I want quality over fast or quantity", then, to the proposal, "Yes, adjusted plan"):** the lean step loop. An audit that day counted 54 pull requests in 24 build days (15 step PRs, 23 Dependabot PRs and 7 proof PRs) and no step finished since Thu 22 Oct 2026. The cost was the ceremony around pull requests, not CI. A flow with one PR per milestone was examined and refused: six checks run only in CI (Semgrep, osv-scanner, actionlint, zizmor, the JUnit skip gate, the PR-title check), CI is the only clean Linux run, the nightly, staging and several gates read `main`, and the squash-only ruleset would turn a milestone into one commit. **What changes:** (1) the step's evidence is in its **step record**, `evidence/steps/<step id, lower case>/record.md`, written while the step is built and committed on the step branch (§2.10, §3.2); (2) **the PR comes last and is short**: the branch is pushed and the PR opened only once passes 1 to 4 are done locally, not as a draft, and its body is not edited afterwards (§2.9, §3.1); (3) **the merge is unchanged from S0-148**: by hand, once the rule is met; no auto-merge *Amended Wed 9 Dec 2026: auto-merge is now allowed on safe PRs only, see §2.9 and decisions-log.* (it was considered, examined in two review rounds and not adopted, by the student's decision of Tue 10 Nov 2026). After the PR is opened, the labeler's result is checked against the step record before any merge, and again after any later push; a step that needs a lane that runs only on GitHub (`e2e`, `ios-lane`) is merged only once that lane is green (§2.9); (4) **pass 2 is one round by default**, and two when the step is security-critical (one definition, §3.4) or round 1 led to a fix in code (§3.1); (5) **Dependabot** opens no PR for a routine version update, and routine updates are taken in one grouped dependency pass before each gate; its security updates still open theirs, and in practice they exist for the npm lockfiles only (§4.14); (6) a **planted-failure proof** is a test in the step or a local run pasted in the step record, never a PR of its own (§4.2); (7) a **split** follows only a natural seam (§1.3). **What does not change:** tests first; the smallest change; `pnpm verify` and every CI check; one PR per step and the squash merge; `ci-ok` required; the `security-critical` label and its rule; the hard rules of §8 (never push to `main`, never deploy, no secrets, never fake a result, never weaken a test, fictitious data only); Conventional Commits and the `Step:` footer; the staging-deploy approval. **Transition:** B04d (#59) finishes under the old form, because its evidence is already in its PR body. The Dependabot PRs open that day are #58, #62, #63 and #65 (Dependabot itself closed #64, the npm group of 4, and opened #65, the npm group of 7, in its place). #58 is a security update (zod, high, `design/tools/map-lab` only, Dependabot alert 9), so it is not deferred: its change is taken now in our own PR, because the ruleset refuses to merge a bot-only branch (its review of Thu 5 Nov 2026 was clean), and #58 is then closed with a comment. #62, #63 and #65 are routine: they are closed with a comment, and their updates are taken in the first grouped pass, before G-F. In the table above and in the S0-146 paragraph, "pastes the real output" and "recorded in the PR" now mean the step record, and "at most two review rounds" stands with one round as the default.

### 1.3 Steps, IDs and size

- **IDs:** `B00` … `B114` in build order (§10). Fix rounds are the one place where a step is several PRs: each fix is a sub-step (`B54.1`, `B54.2` …, `B99.1` …) with its own PR and its own regression test; the step closes when its last sub-step merges. Answer-triggered steps keep their `AT-n` id wherever they are inserted.
- **One step, one PR.** The PR closes the step's issue; `docs/steps.md` shows the step as done only after the merge.
- **Size:** aim for under about 600 changed lines excluding generated files, lockfiles, fixtures and generated pgTAP. A step that will clearly exceed that is split before it starts (`B30a`, `B30b`) with the student's approval, and the split is written into `docs/steps.md`.
- **`docs/steps.md`** is the in-repo progress table (ID, title, phase, status, PR, gate, notes). It is generated at B01 from `design/BUILD-STEPS.md` (the reconciled form of §10) and updated in every step PR.
- **Amended Tue 10 Nov 2026 (S0-163):** *One step, one PR* is unchanged. A step still has its own PR from a branch cut from `main`, CI still runs on it, and the step is done only once that PR is merged. What moves is the evidence: it is in the step record (`evidence/steps/<step id, lower case>/record.md`, §2.10), and the PR is opened last (§3.1). *Size* is amended: the 600 lines stay a guide that triggers the question to the student, not a rule that forces a split. A step is split only along a natural seam, where each part is useful and green on its own. *`docs/steps.md`* is amended: the PR is opened after pass 4, so from B05 on a step does not write its own `pr:` in `docs/steps-status.yaml`. Pass 4 sets its `status` (and `notes`), the PR column of `docs/steps.md` stays empty for those steps, and the squash subject's `(#N)` on `main` names the PR. No commit is added after the PR is opened only to write that number; a later push is made only for the reasons of §2.9.

---

## 2. Repository

### 2.1 Location, hosting and identity

| Item | Decision |
|---|---|
| Remote | Public GitHub repository `cousj` on the student's personal GitHub account (APP-CONCEPT §2 Licence) |
| Local path | `C:\dev\cousj`. The Desktop project folder sits inside a git repository rooted at `C:/Users/christopheryazigi` [V, PLAN §2.3 V1], so the repo must live elsewhere. B01 checks that `git rev-parse --show-toplevel` prints `C:/dev/cousj`. (Section 01 §5.2.1 suggests the WSL file system instead; see Open questions OQ-1) |
| Git identity | Repo-local `user.name` and `user.email` set to the student's personal GitHub no-reply address (the global git e-mail is the student's USJ address [V, PLAN §2.3 V2]) |
| Signing | SSH commit signing with the student's key; GitHub signs squash merges itself |
| Licence | `LICENSE` Apache-2.0 from B01; `NOTICE` lists third-party attributions (OpenStreetMap ODbL, ADEME Licence Ouverte, EPA public domain, fonts, icons) |
| Plan | GitHub Pro through the Student Developer Pack ("Free GitHub Pro while you are a student") [V, education.github.com/pack]. Protected branches on a **private** repository need Pro or higher [V, docs.github.com, about protected branches]. Until Pro is active, the pre-push hook and the Claude deny rules (§2.9, §2.12) carry the protection |
| Never in the repo | Secrets and `.env` files; real personal data; an employer's material; the ownership approval record (kept outside the repository); videos (they go to the evidence archive, §9.5) |
| Line endings | `.gitattributes`: `* text=auto eol=lf`, binaries marked `binary`. The PC is Windows; CI, containers and host scripts are Linux |

### 2.2 Folder structure

```
cousj/
├─ apps/
│  ├─ mobile/                  Expo SDK 57 app (05): src/{app,features,ui,lib}, plugins/ (with-dev-cleartext, 01 §5.2.4), app.config.ts, eas.json
│  └─ console/                 React + Vite + shadcn/ui admin console (06): src/, e2e/ (Playwright specs)
├─ packages/
│  ├─ config/                  shared ESLint flat config, Prettier config, tsconfig bases
│  ├─ design-tokens/           tokens.json (DTCG), contrast-pairs.json, build + contrast test (07 §3)
│  ├─ domain/                  pure TS used by the UI (time, money formatting, links, Navigate URL builders); never authoritative
│  ├─ schemas/                 zod schemas for RPC inputs and outputs; runtime-agnostic (apps and Edge Functions)
│  ├─ api-client/              typed Supabase client, generated database.types.ts, RPC wrappers, error-code mapping
│  ├─ i18n/                    en catalogues (app, console, notification templates), i18next-cli config, pseudo-locale
│  ├─ net/                     safeFetch with the outbound allow-list (08 §15.5)
│  ├─ test-fixtures/           persona ids (mirror of 08 §7.1), claims contract schema, route fixtures, golden data files
│  └─ wallet/                  WalletProvider interface + MockWallet adapter (created in B82, not before)
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/              <YYYYMMDDHHMMSS>_<step>_<slug>.sql, forward-only (02 owns the content)
│  ├─ functions/               Edge Functions (Deno) + _shared/
│  ├─ tests/                   pgTAP: fixtures/personas.sql (08 §7.1), rls/ (generated), rpc/, jobs/, hooks/, realtime/, golden/, security/
│  └─ seed/                    the deterministic demo generator (02 §14) and demo-reset
├─ infra/
│  ├─ supabase-docker/         the vendored upstream self-host compose at a pinned commit, never edited (01 §5.4.4)
│  ├─ compose/                 docker-compose.yml (include + override), docker-compose.dev.yml (sidecar), images.lock, .env.example
│  ├─ caddy/                   Caddyfile.tmpl (TLS, sites, headers, coordinate-free logs, 01 §7.2)
│  ├─ keycloak/                realm-usj-dev.json, personas.example.md (dev-only values, 01 §8.2), login theme
│  ├─ osrm/                    build and refresh scripts (04 §3.9), PBF date record
│  ├─ watchdog/                the optional Uptime Kuma host's files (01 §14.4)
│  ├─ waf/                     the test WAF of the `waf` profile: coraza.conf, cousj-exclusions.conf (01 §7.4; added Wed 7 Oct 2026, ADD-SEC)
│  └─ scripts/                 host-side bash (shellcheck-clean): preflight.sh, deploy.sh, smoke.sh, backup.sh, restore.sh, restore-drill.sh, gen-secrets.sh, host-audit.sh, demo-reset.sh, lan-host.sh
├─ e2e/maestro/                flows by area with 05 §19.2 ids (auth/, publish/, find/ …), suites/, common/, quarantine.yaml
├─ tests/integration/          Vitest suites against the local stack (*.int.test.ts), including 08's HTTP-surface suite
├─ security/                   rls-matrix.yaml, rpc-matrix.yaml, rls-gen.ts, matrix-coverage.ts, config-check.ts, inventory-check.ts,
│                              splinter-allow.yaml, exceptions.yaml, licence-exceptions.yaml (A3), gitleaks.toml, semgrep/ (rules + fixtures), zap/, demo-attacks.sh,
│                              reports/<YYYY-MM-DD>/ (git-ignored except README.md)
├─ load/k6/                    morning-peak scenario (B101)
├─ tools/                      Node 24 TypeScript scripts run with plain node: doctor.ts, checks/, docs/, golden/, ci/, vehicle-models/
├─ evidence/                   small text evidence per step (index.md, steps/<id>/ with the step record record.md, steps/TEMPLATE.md and deps/<gate>.md, the grouped dependency pass's record (S0-163), pentest/<date>/, waf/<date>/, dg-rehearsal/, load/); videos live in the archive
├─ docs/                       §9: README.md, concept/, design/, td/, fs/, sd/, ig/, dg/, ug/, ag/, presentation/, handover/, adr/, runbooks/, gates/, external/,
│                              generated/, rcm.yaml, features.yaml, data-inventory.yaml, steps.md, decisions-log.md, AI-USAGE.md, dev-log/, devices.md
├─ .github/                    workflows/, ISSUE_TEMPLATE/step.yml, PULL_REQUEST_TEMPLATE.md, CODEOWNERS, dependabot.yml, labeler.yml
├─ .githooks/                  pre-commit, commit-msg, pre-push (no hook framework dependency)
├─ .claude/settings.json       deny rules (§2.12)
├─ codemagic.yaml              the iOS simulator lane (§5.5)
├─ CLAUDE.md  README.md  SECURITY.md  CONTRIBUTING.md  CHANGELOG.md  LICENSE  NOTICE
└─ package.json  pnpm-workspace.yaml  pnpm-lock.yaml  tsconfig.base.json  .nvmrc  .editorconfig  .gitattributes  .gitignore
```

- The folders the task requires are all present: `apps/mobile`, `apps/console`, `supabase/{migrations,functions,tests,seed}`, `infra/{compose,caddy,keycloak,osrm}`, `docs/`, `tools/`.
- **Mapping for the other sections:** 01 writes `scripts/doctor.ts` and `scripts/<name>.sh`; here the Node script is `tools/doctor.ts` and the host scripts are `infra/scripts/<name>.sh`. 08 writes `evidence/pentest/<date>/`; that path is kept (top-level `evidence/`). 07's `packages/design-tokens/scripts/contrast.test.ts` stays where 07 puts it.

### 2.3 Workspace, package manager and pins

| Item | Decision | Why |
|---|---|---|
| Node | 24 LTS: `.nvmrc` = `24`, `engines.node` = `>=24.12 <25` | Type stripping is stable from v24.12.0, so `tools/*.ts` run with plain `node` and no build step [V, nodejs.org/api/typescript.html] |
| Package manager | pnpm, pinned in `packageManager` (exact version recorded at B01), via Corepack (01 §5.2.1); workspaces `apps/*`, `packages/*`, `tools`, `tests/*` | Expo supports pnpm monorepos first-class [V, docs.expo.dev/guides/monorepos] |
| Linker | `nodeLinker: hoisted` in `pnpm-workspace.yaml` | Some React Native libraries fail with isolated installs; hoisted is Expo's documented fallback [V, same page]; MapLibre and other native modules make the safe choice worth it |
| Release-age guard | `minimumReleaseAge: 10080` (7 days, in minutes); `minimumReleaseAgeExclude` only for a security fix, with an ADR line | Delay against freshly published malicious versions [V, pnpm.io/settings/dependency-resolution: unit minutes, added in v10.16]. This is the pnpm form of 08 §18.1's npm `min-release-age=7` |
| Install scripts | `strictDepBuilds: true` with an explicit `allowBuilds` map, reviewed in the PR that adds a package | Unreviewed dependency build scripts fail the install [V, pnpm.io/settings/build]; the pnpm form of 08's `ignore-scripts` evaluation |
| CI install | `pnpm install --frozen-lockfile` (the pnpm form of `npm ci`) | The lockfile is the source of truth |
| Expo | SDK 57 (`expo` ~57.0.25 today), React Native 0.86.3, React 19.2.3 [V, the SDK 57 default template's `package.json`]; SDK 57 through submission (01 §1 principle 7); Dependabot ignores Expo SDK, React Native and React majors | A moving SDK is a regression source |
| TypeScript | `~6.0.3`, the SDK 57 template's pin [V]. TypeScript 7 is published but not adopted: `typescript-eslint` 8.x requires `typescript <6.1.0` [V, npm registry peer range] | Tooling compatibility |
| Other pins | Supabase CLI as the `supabase` npm dev dependency (exact); Maestro CLI by exact version from its GitHub release with a SHA-256 check (never a piped install script); Deno matching the Supabase edge runtime; Docker images by digest in `infra/compose/images.lock` (01 §3) | Reproducible local and CI runs |

Root `package.json` scripts (cross-platform Node; names shared with 01 §5.2.5, 04, 05 and 07):

| Script | Does |
|---|---|
| `dev:up` / `dev:down` / `dev:doctor` | start or stop the CLI stack (`supabase start -x vector,logflare`) and the sidecar compose (Keycloak, OSRM, tiles, later MockWallet); check tool versions, `.wslconfig`, ports and the single issuer host (01 §5.2) |
| `mobile:dev` / `android:device` | Expo dev server with `APP_ENV=development`; build and install the development build on the connected phone (`adb reverse` when needed) |
| `console:dev` | Vite dev server for the console |
| `db:reset` | `supabase db reset` (migrations + the CLI seed) then the demo generator for `local` |
| `demo:reset --target <name>` | the demo generator (§4.6); `<name>` is `local` or `staging` (staging goes through `infra/scripts/demo-reset.sh` on the host); any other target is refused |
| `lint` / `format` / `format:check` / `typecheck` | ESLint, Prettier, `tsc -b` |
| `test` | unit tests of every workspace (Vitest and Jest) |
| `db:test` | `supabase test db`, with no scheduled job launching (`tools/ci/db-test.ts`) |
| `functions:test` | `deno test` on `supabase/functions` |
| `int:test` | Vitest integration suites against the running local stack |
| `e2e:android -- --suite <name>` / `e2e:console` | Maestro on the running emulator or phone / Playwright |
| `db:lint` / `db:advisors` / `db:types` | `supabase db lint --level warning --fail-on error`; splinter (§4.14); `supabase gen types` with a drift check |
| `rls:gen` / `golden:gen` | `security/rls-gen.ts` (08 §7.2); `tools/golden/gen.ts` |
| `tokens:build` / `tokens:test` / `tokens:check` | 07 §3: build the themes from `tokens.json`; the contrast test; the drift check |
| `osrm:build` / `tiles:build` | 01 §9 and 04 §3.9 builds |
| `env:check` | 01 §6.5 name-only checks |
| `docs:gen` / `docs:check` / `docs:pdf` | regenerate generated docs; run the docs gates; build PDFs in the pinned pandoc container |
| `security:all` | every local security tool; report in `security/reports/<date>/` (§4.14; 08 §25.7) |
| `verify:fast` | lint, typecheck, unit tests, `docs:check`, `env:check` (the pre-push hook runs it) *Amended Wed 9 Dec 2026:* the hook runs it, or a narrower scope for docs-only or package-only pushes (decisions log). |
| `verify` | everything the required CI checks run, locally and in the same order (§5.2) |

### 2.4 Naming conventions

| Thing | Rule | Example |
|---|---|---|
| Workspace packages | `@cousj/<name>` | `@cousj/api-client` |
| App ids, schemes, display names | section 01 §7.3 and 05 §18 (§6.3 here) | `app.cousj.dev`, `cousj-dev://` |
| TS files | components and screens `PascalCase.tsx`; hooks `useThing.ts`; other modules `kebab-case.ts`; Expo Router files follow the router's rules | `TripCard.tsx`, `useTrip.ts`, `format-eta.ts` |
| TS identifiers | `camelCase` values and functions, `PascalCase` types and components; no `enum` in `tools/` and `packages/` (string unions; Node type stripping rejects enums [V]); database enums come from the generated types | `type Direction = 'to_campus' \| 'from_campus'` |
| Unit tests | `*.test.ts(x)` next to the code | `format-eta.test.ts` |
| Integration tests | `tests/integration/<area>/<slug>.int.test.ts` | `requests/accept-race.int.test.ts` |
| pgTAP | `supabase/tests/<area>/<nnn>_<slug>.test.sql`; generated files start with `-- GENERATED, do not edit`; each file declares `-- covers: <function>` for the RPC coverage check | `rpc/040_accept_ride_request.test.sql` |
| Maestro flows | 05 §19.2 ids and paths (`auth-01` = `e2e/maestro/auth/sign-in.yaml`); each flow carries `tags: [<suite>, scene:<demo scene id>]` | `find-01` |
| SQL | 02 §1.2 conventions (snake_case, plural tables, `_at`, `_on`, `_local`, `_minor`, `_m`, `_s`, `<table>_<what>_chk`, `<table>_<cols>_idx`, `<table>_<cmd>` policies); client RPCs verb_noun in `public`, staff RPCs `admin_*` / `staff_*`, service RPCs in `svc`, helpers and jobs in `private` (`private.job_*`) (03 §1.1) | `public.publish_trip` |
| Migrations | `<YYYYMMDDHHMMSS>_<step>_<slug>.sql`, lower case | `20261012190000_b11_identity_settings.sql` |
| Settings keys | 03 §1.6 and the registry of 06 §11 | `features.wallet` |
| i18n keys | `<namespace>.<screen>.<element>[.<variant>]`, camelCase segments; errors `errors.<code>` (the RPC `hint`, 03 §1.3); notifications `notifications.<event>.{title,body,lockScreen}` | `publish.seats.label` |
| Branches | `step/<step>-<slug>`, `fix/<step>-<slug>`, `docs/<slug>`; Dependabot's own names. *Amended Tue 10 Nov 2026 (S0-163): the grouped dependency pass (§4.14) uses `deps/<gate, lower case>`. Its commits and its PR carry the footer `Step: <the gate's step id>` (`Step: B22` for G-F), which the commit-msg hook accepts. A security fix of a container image or of a pinned Action, found by the monthly advisory review, is taken at once from `deps/<slug>`, with the footer of the step in progress* | `step/b33-requests-invites`; `deps/g-f` |
| ADRs | `docs/adr/NNNN-kebab-title.md` (context, decision, consequences, status) | `0003-ios-simulator-lane.md` |
| Gate records | `docs/gates/<gate>.md` | `docs/gates/G-Q.md` |
| Evidence | `evidence/steps/<step>/…` (small text and images); videos in the archive, listed in `evidence/index.md` with SHA-256 | `evidence/steps/b14/push-latency.txt` |
| Step record (added Tue 10 Nov 2026, S0-163) | `evidence/steps/<step id, lower case>/record.md` is the record of the step's own pull request, made from `evidence/steps/TEMPLATE.md` and committed on the step branch (§2.10). Another pull request that carries the same `Step:` id (a `fix/*`, `docs/*` or `deps/<slug>` branch, a red-nightly fix) has its own record from the same template, `evidence/steps/<step id, lower case>/<short-slug>.md`, with the items that do not apply marked N/A. The grouped dependency pass (§4.14) uses `evidence/deps/<gate, lower case>.md`, never the gate step's own folder. A Dependabot security-update PR has no record file: nothing is pushed to the bot's branch, so its review record is a PR comment (§4.14). A merged record is never rewritten: a later correction is appended as a dated line, with the reason. *Amended Mon 16 Nov 2026 (B01b realign, audit of Fri 13 Nov 2026):* a step built in parts under one step id (B05b's five parts, B18's parts) has one record per part, `evidence/steps/<step id, lower case>/<part slug>.md` (`b05b/theme.md`, `b18/scaffold.md`), and no `record.md`; a lettered split (B11a, B11b, B11c) gives each part its own step id, so each has its own `record.md` | `evidence/steps/b33/record.md`; `evidence/steps/b33/fix-invite-expiry.md`; `evidence/deps/g-f.md` |
| Environment variables | 01 §6.2 names; public build-time values `EXPO_PUBLIC_*` / `VITE_*` only, never a secret (they are inlined in plain text [V, research 05 §7.2]) | `EXPO_PUBLIC_SUPABASE_URL` |

### 2.5 TypeScript configuration

`packages/config/tsconfig.base.json`, extended everywhere:

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noPropertyAccessFromIndexSignature": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "noEmit": true
  }
}
```

| Project | Extends / adds |
|---|---|
| `packages/domain`, `schemas`, `test-fixtures`, `net`, `tools` | base + `"exactOptionalPropertyTypes": true`, `"erasableSyntaxOnly": true` (Node type stripping) [V] |
| `apps/mobile` | `expo/tsconfig.base` + the base flags (not `exactOptionalPropertyTypes`, which fights React Native prop typings [I]); alias `@/*` → `src/*` (*amended Sun 18 Oct 2026, S0-157, B04b: not `noPropertyAccessFromIndexSignature` either, because Expo inlines only the `process.env.EXPO_PUBLIC_X` form; `types: ["jest", "node"]`, which TypeScript 6 needs; the alias waits until a path is long enough to need it*) |
| `packages/api-client`, `tools` | the first row's `tsconfig.node.json` + `"lib": ["ES2023", "DOM", "DOM.Iterable"]` (*amended Tue 22 Dec 2026, for the whole project: their tests use `fetch`, `RequestInfo`, `URLSearchParams` and `WebSocket`; DOM types came by accident from `@types/jsdom` until jsdom 20 left the lockfile*) |
| `apps/console` | base + `"jsx": "react-jsx"`, `"lib": ["ES2023", "DOM", "DOM.Iterable"]` |
| `supabase/functions` | type-checked by `deno check`, not `tsc` |
| Generated database types | `supabase gen types typescript --local` → `packages/api-client/src/database.types.ts`; CI regenerates and fails on any diff |

Rules: no `any` (`@typescript-eslint/no-explicit-any` is an error; use `unknown` and a zod parse); no non-null assertion on network data; every RPC call goes through `@cousj/api-client`, which parses the response with `@cousj/schemas`; money is the branded `Minor` integer type (06 R-9); times are UTC in data and Asia/Beirut on screen (03 §1.5, 06 R-10).

### 2.6 Lint, format and static checks

| Tool | Scope | Configuration | Gate |
|---|---|---|---|
| ESLint 9 (flat config) | all TypeScript | `eslint-config-expo` (mobile), `typescript-eslint` `strict-type-checked` (packages, tools) and `recommended-type-checked` (apps), React hooks rules | 0 errors; 0 warnings in changed files |
| Custom rules (`no-restricted-syntax`, `no-restricted-imports`) | mobile, console | (1) no physical direction style keys (`marginLeft/Right`, `paddingLeft/Right`, `left`, `right`, `borderLeft*`, `borderRight*`, `textAlign` left or right): use `*Start` / `*End`, so a later Arabic/RTL version is configuration; (2) `react/jsx-no-literals` (every visible string is a key); (3) `@supabase/supabase-js` only inside `@cousj/api-client`; (4) no server-only code in apps; (5) no `console.*` in app code (a logger that strips personal data); (6) console: no `.insert`/`.update`/`.delete`/`.upsert` after `.from(...)`, no `localStorage`, `indexedDB` or `document.cookie` (06 R-2, R-5). *Amended Sun 18 Oct 2026 (S0-156, B04a): (2) is `no-restricted-syntax` on JSX text, string and template children and the string values of visible props (`accessibilityLabel`, `accessibilityHint`, `aria-label`, `placeholder`, `title`, `label`), because eslint-plugin-react 7.37.5 accepts ESLint up to ^9.7 and the repository runs ESLint 10; (1) also covers `border(Top\|Bottom)(Left\|Right)Radius`; (4) and (6) arrive with the code they guard*. *Amended Fri 13 Nov 2026 (B13b): (4) refuses, in the app and the console, `@cousj/push` and any path into `supabase/functions` or `packages/push`, imported, `import()`-ed or required; `supabase/functions` itself is Deno code, left out of ESLint and checked by `deno check` and `deno lint` in `functions:test`* | error |
| Accessibility lint | mobile | 05 §19.1 lists `eslint-plugin-react-native-a11y`, but its peer range stops at ESLint 8 [V, npm registry]. B04 adopts it only if a flat-config release for ESLint 9 exists by then; otherwise RNTL role-and-name tests carry the check (§4.10) | error when adopted |
| Prettier 3 | TS, JSON, YAML, Markdown | `printWidth 100`, `singleQuote`, `trailingComma all` | `format:check` |
| markdownlint-cli2 | `docs/**`, `*.md` | line length off; heading rules on | 0 errors on changed files |
| lychee | docs links | nightly only (external links are flaky) | report |
| actionlint + zizmor | `.github/workflows/**`, `dependabot.yml` | zizmor (MIT) is static analysis for GitHub Actions and Dependabot [V, github.com/zizmorcore/zizmor] | 0 findings at High (08 §18.1), 0 at medium or above as a house rule |
| shellcheck | `infra/scripts/*.sh` | default | 0 findings |
| SQL | migrations and functions | `supabase db lint --level warning --fail-on error` (plpgsql_check) [V] (*amended Sun 18 Oct 2026, B03a: with `--schema public,private,svc`, and `wallet` from B82 (Sat 26 Dec 2026); PostGIS's own functions in `extensions` fail plpgsql_check and are third-party code*); splinter (§4.14); `tools/checks/sql-conventions.ts`: every `SECURITY DEFINER` function has `set search_path = ''` and the `revoke … from public, anon` pair; no `execute` built with `\|\|`; every `create table` in our schemas enables RLS in the same migration; every `public` and `svc` function has `COMMENT ON FUNCTION` | 0 errors |
| i18n | `packages/i18n` | `i18next-cli` completeness (05 §19.1); unused keys fail; the banned-words list `packages/i18n/banned-words.json` (`fare`, `tariff`, `students` in app copy, because on-screen copy says "USJ community" (index S0-18, campus update of 2 Oct 2026), and whatever 07 §8 adds; 06 R-13). *Amended Sun 18 Oct 2026 (S0-156, B04a): `tools/checks/i18n.ts` (`pnpm i18n:check`) on the TypeScript compiler the repository already has, in place of `i18next-cli` 1.77, whose `@swc/core` needs an install script that `strictDepBuilds` refuses unreviewed and which brings `react-i18next`, `inquirer` and a file watcher; it fails on a missing key, an unused key, a prefix that matches no key, a key name outside 05 §13.2's form and 07 §8.3's banned patterns, kept in `banned-words.json` with their exceptions* | error |
| Location code-path guard | mobile | Semgrep: no `requestBackgroundPermissionsAsync`, `startGeofencingAsync`, `ACCESS_BACKGROUND_LOCATION` or `NSLocationAlways*` anywhere in the app source, the live-location module (B38a; core since S0-58) included: it uses only `startLocationUpdatesAsync` with When-In-Use and the foreground service, and its arrival detector is on-device logic, not an OS geofence (08 §8.1 L-2, PT-LIVE-06; 05 §10.4; 04 §5.3) (research 09 verification #5: guard the code path, not the plist; 08 §18.3) | error |
| Cleartext, profile and parity guards | config | 01 §6.5 `cleartext-guard`, `profile-guard`, `stack-parity` | error |
| Tokens | `packages/design-tokens` | `tokens:check` and `tokens:test` (07 §3) | error |

### 2.7 Git hooks

`.githooks/` is activated by `pnpm install`: `prepare` runs `tools/checks/set-hooks.ts`, which sets `core.hooksPath` to `.githooks` and does nothing only where the project has no `.git` (as built, 26 Dec 2026: an exported copy must still install). No hook framework dependency.

| Hook | Runs | Blocks when |
|---|---|---|
| `pre-commit` | `gitleaks protect --staged` (config `security/gitleaks.toml`, with 08 §22.3's PII rules); Prettier check on staged files | a secret-like or PII-like finding; an unformatted file |
| `commit-msg` | Conventional Commits check (§2.8) | the message does not match |
| `pre-push` | refuses any push to `refs/heads/main` and any tag push (tags are the student's); runs `pnpm verify:fast` *(Amended Wed 9 Dec 2026: or a narrower scope for docs-only or package-only pushes)* | pushing `main` or a tag; a failing fast check |

### 2.8 Commit conventions

- **Conventional Commits 1.0**, in English, imperative mood, subject ≤ 72 characters: `type(scope): subject`.
- **Types:** `feat`, `fix`, `test`, `docs`, `refactor`, `perf`, `build`, `ci`, `chore`, `revert`.
- **Scopes:** `mobile`, `console`, `db`, `rls`, `auth`, `rpc`, `jobs`, `realtime`, `push`, `maps`, `routing`, `pricing`, `wallet`, `live`, `seed`, `e2e`, `infra`, `ci`, `security`, `docs`, `deps`, `i18n`, `tokens`.
- **Footer:** `Step: <id>` (required), `Refs: #<issue>`, `BREAKING CHANGE:` when an RPC changes incompatibly (§6.4).
- **Tests first, visible:** the first commit of a step is `test(<scope>): add failing tests for <behaviour>`. The PR body carries the red output of that commit and the green output of the last one (history on `main` is squashed; the PR keeps both). *Amended Tue 10 Nov 2026 (S0-163): the step record carries both outputs, with the SHA of the red test commit and of the commit `pnpm verify` ran green on, both taken after the rebase of §2.9. The record is committed on the step branch, so it stays in the repository after the squash.*
- **Merge:** squash only; the PR title is the squash subject and must itself be a valid Conventional Commit (`tools/ci/pr-title.ts`, no third-party action).
- AI assistance is disclosed in `docs/AI-USAGE.md` (one line per session), not in commit trailers.

### 2.9 Branching, protection and merge

- `main` is always releasable and demoable. Every change reaches it through a PR from `step/*`, `fix/*`, `docs/*` or Dependabot.
- **Ruleset on `main`** (created by the student once GitHub Pro is active): pull request required; required status check `ci-ok` with "require branches to be up to date"; conversation resolution required; squash merge only; linear history; force pushes and deletion blocked; no bypass list [I: on a personal repository an empty bypass list applies the rules to the owner too; checked when the ruleset is created in B02]. Required approvals = 0: the PR author and the merger are the same GitHub account (Claude works through the student's `gh` login), so an approval cannot be given; the merge itself is the student's act.
- *Amended Sat 17 Oct 2026:* the ruleset was created on Sat 17 Oct 2026 with the student's approval (id 25299526: deletion and force-push blocked, linear history, pull request with 0 approvals and conversation resolution, squash only, no bypass; `ci-ok` is added at B02), and **S0-148** lets Claude merge once every check is done: Claude **merges** a PR in `cousj` itself (squash, `gh pr merge <n> --squash`), with no click from the student, once every check is done: both review rounds of pass 2 are finished (S0-146) with no high or medium finding left open, every finding is proven and fixed or recorded with its reason, `pnpm verify` is green and, from B02, the required check `ci-ok` too, the Definition of Done is ticked with evidence and the PR is out of draft. **Unchanged:** nothing is pushed to `main` directly (the ruleset on `main` stays: pull request required, no bypass); tags, releases and the staging and production deploys stay the student's approval; secrets, accounts, payments and e-mails stay the student's. The deny rule `Bash(gh pr merge*)` is removed; `Bash(gh api *merge*)` stays, so merges go only through `gh pr merge`.
- *Amended Tue 10 Nov 2026 (S0-163):* a step branch is pushed and its PR opened only once passes 1 to 4 are done locally (§3.1). The PR is not opened as a draft, and its short body (§2.10) is not edited after it is opened, so "out of draft" in the line above no longer applies. **The merge rule** is stated once, in `CLAUDE.md` step 10 (since 9 Dec 2026); §3.1's "Pull request and merge" row, §8 step 10 and `CONTRIBUTING.md` §2 repeat it. It is unchanged from S0-148: Claude merges by hand (squash, `gh pr merge <n> --squash`) only when the review is clean (both rounds when a second one was required, §3.1), every finding is proven and fixed or recorded, `pnpm verify` is green and the newest `pr-checks` run on the head commit has completed with `ci-ok` green (S0-148). No auto-merge was used from Tue 10 Nov 2026 (S0-163) to Tue 8 Dec 2026. Since Wed 9 Dec 2026: Auto-merge is allowed only after a clean different-model critique: Claude may arm `gh pr merge --auto --squash --match-head-commit <sha>` on a PR that is not critical (not labelled `security-critical` and not changing the rules, hooks, checks, workflows or `.claude/settings.json`), needs no `e2e` or `ios-lane` lane and carries out no decision the student has not answered (student's choice, 9 Dec 2026). Everything except waiting for `ci-ok` must hold before arming (`pnpm verify` green, the step record done, the labels checked after the `label` job ran on that head commit). Before any new push Claude runs `gh pr merge --disable-auto`, and re-arms only after a fresh critique. Never arm a Dependabot PR or any PR another account may push to; if the head changes while armed, disarm and re-critique. Critical PRs are merged by hand after their full review. **The labeler cross-check** comes before the merge. No PR exists during pass 2, so the step is classified as security-critical or not from §3.4's definition. After the PR is opened, Claude waits for the `label` job of `labeler.yml` and reads the PR's labels (`gh pr view <n> --json labels`). If the PR carries `security-critical`, by path or by hand, and the step record did not treat the step as security-critical, the missing second round and `/security-review` are done and recorded in the step record before any merge. **A lane that runs only on GitHub.** The `e2e` smoke and the iOS lane (`ios-lane`) run on the step's PR by label and are not part of `ci-ok` (§3.2 C2, D3). A step that needs one is merged only once that lane is green on the head commit. The lane's run link is recorded in a PR comment, not in a new commit (a commit would restart the runs), and the step record says in advance which lane the step needs. **A Dependabot PR** is merged by hand like every PR, once it is reviewed and `ci-ok` is green on the head commit that was reviewed (§4.14). **Any later push.** After any later push to the PR (a fix to a red check, a rebase because `main` moved, anything else), `pnpm verify` is green on the new head, the passes the push needs are redone and the step record is updated before the merge. The labeler cross-check is made again once the `label` job has run on the new head: a push can add a `security-critical` path, and the labeler only adds labels. A step is still done only once its PR is merged. The grouped dependency pass (§4.14) reaches `main` through a PR from `deps/<gate, lower case>` (§2.4). *Amended since 9 Dec 2026: the merge rule is now stated in `CLAUDE.md` step 10; it adds a clean critique by an independent reviewer of a different model before every merge, and a PR that carries out a step 2 decision the student has not answered waits for the student's answer.*
- *Amended Wed 9 Dec 2026 (the student's decision; decisions log):* "require branches to be up to date" is off on the ruleset (`strict_required_status_checks_policy: false`, read back from the GitHub API the same day). The rest of the ruleset is unchanged: `ci-ok` required, a pull request required, linear history, squash only, force pushes and deletion blocked, no bypass. The student's words, answering "Turn off 'require branches up to date' so a second cloud lane can run?": "yeah go ahead if u think thats the right move". Why: a PR that is behind `main` with `ci-ok` green merges without a rebase and a new run, which saves CI minutes and lets two cloud lanes run at once. The gap it opens: two PRs can each be green on an older `main` and break `main` once both are merged. The guard: the nightly's `pr-suite` job calls `pr-checks.yml`, so `static`, `unit` and `db` run on `main` from the one definition (§5.3). *Amended the same day (the lighter option; the Orchestrator relays the student's standing rule of Wed 9 Dec 2026):* it runs only when `main` moved since the last green run (lighter option): a `gate` job skips it on the schedule when the newest earlier run that tested the suite passed it on `main`'s current commit; a failed or cancelled last run, a manual dispatch and any API error run it (at most about 20 min a night, nothing on nights with no merge after a green nightly). A red nightly on `main` stops the line like a P0: the next PR is its fix or revert (below, §4.8; `CLAUDE.md`, "Stop when"). A rebase "because `main` moved" (S0-163 above) is no longer needed for the merge; a step branch is still rebased on `main` before its local checks. The edit-only rule of `ci-ok` (§5.2, amended the same day) stays as safe as a normal run: both rest on a run of the same head commit against the `main` of that run's time.
- **Three independent layers stop Claude from merging or pushing `main`:** the ruleset; the `pre-push` hook; the `.claude/settings.json` deny rules. The repo `CLAUDE.md` states the rule in words (§8). *Amended since 9 Dec 2026: these layers still stop pushes to `main`; Claude merges PRs under `CLAUDE.md` step 10 (S0-148 removed the merge deny rule).*
- A step branch is rebased on `main` (never merged into it) before it leaves draft (*S0-163: before pass 3's `pnpm verify`, so the SHAs of the red test commit and of the verified commit are written in the step record after that rebase and are commits of the branch as it is pushed. If the branch is rebased or rewritten later (`main` moved, a gitleaks rewrite), `pnpm verify` is run again and the record's SHAs and green output are updated before the PR is opened or the fix is pushed; the red output stays, only its SHA changes*); force-pushing a **step branch** is allowed with `--force-with-lease`, never `main`.
- After merge, GitHub deletes the branch automatically. If the next nightly on `main` is red, the next PR is its fix or revert, before any new step (§4.8).
- `CODEOWNERS`: `* @<student-github-handle>` (kept for the handover).

### 2.10 Pull request template (`.github/PULL_REQUEST_TEMPLATE.md`) and step record template (`evidence/steps/TEMPLATE.md`)

**Amended Tue 10 Nov 2026 (S0-163):** this section held one long pull request template, whose body carried the red and green outputs, the pass log, the review rounds and the Definition of Done. It now holds two templates, and both copies below are the live text, rewritten because they are instructions, not history. **The step record** holds everything the PR body held. Each step's own pull request has one, `evidence/steps/<step id, lower case>/record.md`, made from `evidence/steps/TEMPLATE.md`; §2.4 names the record of any other pull request. It is written while the step is built and committed on the step branch, so it stays in the repository after the squash merge. It names the commit `pnpm verify` ran green on: the last commit that changes anything but the record itself and the other docs of pass 4. A merged record is never rewritten: a later correction is appended as a dated line. **The pull request template is short:** the step, `Closes #<issue>`, the path of the step record and the labels' reasons. Nothing is pasted or ticked in the PR body, so it is not edited after the PR is opened. The run link of a lane that runs only on the PR (C2, D3) goes in a PR comment (§2.9). B04d (#59) finishes under the old form.

The pull request template (`.github/PULL_REQUEST_TEMPLATE.md`):

````markdown
<!--
Short on purpose (S0-163; design 09 §2.10). Open the pull request only once passes 1 to 4 are done locally,
and not as a draft. The evidence is in the step record on this branch, so nothing is pasted or ticked here,
and this body is not edited after the pull request is opened. A lane's run link goes in a comment.
-->

## Step

<!-- Step ID and title from docs/steps.md, e.g. B33 Requests and invites. One step per PR. -->

Step:
Closes #

## Step record

<!-- The record committed on this branch, made from evidence/steps/TEMPLATE.md. It holds the red and the green output, the pass log, the review record and the Definition of Done. A pull request that is not the step's own names its own record: evidence/steps/<step id, lower case>/<short-slug>.md, or evidence/deps/<gate, lower case>.md for the grouped dependency pass (design 09 §2.4). -->

Record: `evidence/steps/<step id, lower case>/record.md`

## Labels

<!-- One line per label on this PR, with its reason: `security-critical` (the .github/labeler.yml paths this PR touches, or why it was set by hand), `e2e`, `ios-lane` (a PR with either is merged only once the lane is green), `docs:n/a` (why no doc changes). Write "none" if there is none. After the PR is opened, the labeler's result is checked against the step record before any merge (design 09 §2.9). -->

Labels:
````

The step record template (`evidence/steps/TEMPLATE.md`):

````markdown
# Step record

<!--
The step record (S0-163; design 09 §3.2). Copy this file to evidence/steps/<step id, lower case>/record.md on
the step branch, for example evidence/steps/b33/record.md, and fill it in while the step is built. It holds
what the pull request body held before S0-163: the red and the green output, the pass log, the review record
and the Definition of Done. The pull request body only names this file, so nothing is pasted or ticked there.
Every output here is pasted from a real run. Fictitious data only.

record.md is the record of the step's own pull request. Another pull request that carries the same Step: id
uses evidence/steps/<step id, lower case>/<short-slug>.md, and the grouped dependency pass uses
evidence/deps/<gate, lower case>.md (design 09 §2.4). Items that do not apply are marked N/A with a reason.

Rebase the branch on main before pass 3's pnpm verify, and write both SHAs below after that rebase: they are
commits of the branch as it is pushed. If the branch is rebased or rewritten later (main moved, a rewrite),
run pnpm verify again and update both SHAs and the green output before the pull request is opened or the fix
is pushed; the red output stays, only its SHA changes. After the merge a record is never rewritten: a later
correction is appended at its end as a dated line, with the reason.
-->

## Step

<!-- Step ID and title from docs/steps.md, e.g. B33 Requests and invites. One pull request per record. -->

Step:
Issue: #
Design: <!-- the design sections and other-section steps this implements, e.g. 03 §4.4, 04 C-3, 05 MOB-09 -->
Lanes on the pull request: <!-- `e2e`, `ios-lane`, or none: the lanes that run only on GitHub and that this step needs (C2, D3). With one, the pull request is merged only once the lane is green (design 09 §2.9). -->

## Goal and scope

<!-- 2-4 lines. List anything deliberately left out. -->

## Brief and concept rows

<!-- rcm.yaml row IDs this step advances -->

## Tests first (pass 1)

Red test commit (the first commit of the step, `test(...)`), full SHA as it is on the pushed branch (after the rebase on main):

Red output of that commit (trimmed to the failing assertions):

```text

```

Verified commit (the last commit that changes anything but this record and the other docs of pass 4), full SHA as it is on the pushed branch (after the rebase on main):

Green output of `pnpm verify` on the verified commit (summary line of every suite):

```text

```

## Pass log

- [ ] Pass 1 build: tests red → green
- [ ] Pass 2 review, round 1: Claude `/code-review high` on the diff and an independent Claude reviewer's second review (S0-162); every finding proven by a test or a command, then fixed or recorded (list them below)
- [ ] Pass 2 review, round 2 on the fixed diff: required when the step is security-critical (design 09 §3.4: a `security-critical` path of `.github/labeler.yml`, the step card's header, or §3.4's list) or when round 1 led to a fix in code that is not a test, a comment or a doc (S0-163); otherwise N/A with that reason
- [ ] Pass 2 `/security-review` with the independent cross-check: required only when the step is security-critical (the same definition); otherwise N/A with that reason
- [ ] Pass 3 verify: regression, compatibility, accessibility, security (below)
- [ ] Pass 4 document and evidence
- Review record (one round, or two; never more): <!-- per round: every finding, its proof (the test or the command, with its output), the fix or where it is recorded, and the pass it sent the step back to -->

## Definition of Done (docs/design/09 §3.2; N/A needs a reason)

### A. Scope

- [ ] A1 Step issue carries the step card
- [ ] A2 Only files this step needs; no drive-by refactor
- [ ] A3 No new dependency, or: ADR + licence line + cost row
- [ ] A4 Design followed; any deviation recorded and the design doc updated

### B. Tests

- [ ] B1 Unit tests (Vitest / Jest + RNTL)
- [ ] B2 pgTAP for every new table, policy, grant, RPC, trigger, job; matrix rows + generated tests in sync
- [ ] B3 Integration test for every new RPC path the app calls
- [ ] B4 Maestro flow (05 §19.2 id) for every new or changed user-visible flow
- [ ] B5 Negative tests: forbidden personas, invalid input, boundaries, rate limits, idempotent replay
- [ ] B6 Golden data changed only with a written reason

### C. Regression

- [ ] C1 `pnpm verify` green on the verified commit (output above); `ci-ok` on the pull request's head commit is the merge gate (S0-148), checked by GitHub at merge and not pasted here
- [ ] C2 Latest nightly on main green (link), or this step runs the E2E lane on its pull request (the `e2e` label, named in the PR body): the pull request is then merged only once the lane is green, and the lane's run link goes in a PR comment
- [ ] C3 No test deleted, skipped or weakened; quarantine only per §4.11

### D. Compatibility (tier: T-min / T-std / T-full)

- [ ] D1 Borrowed Android phone: changed screens checked (model + Android version)
- [ ] D2 Emulator: changed Maestro flows green (output)
- [ ] D3 T-std when required: small screen, font 2.0, landscape (outputs); the iOS simulator lane runs on the pull request (the `ios-lane` label, named in the PR body): the pull request is then merged only once the lane is green, and the lane's run link goes in a PR comment
- [ ] D4 Offline / poor network behaviour of changed flows
- [ ] D5 Backend change compatible with the last tagged app build (or app.min_version raised)

### E. Accessibility

- [ ] X1 Role + accessible name on every control; tests query by role and name
- [ ] X2 Targets >= 48 dp; tokens contrast test green; no information by colour only
- [ ] X3 TalkBack pass on changed screens (notes)
- [ ] X4 Console: axe 0 serious/critical; 0 CSP violations

### F. Security and privacy

- [ ] F1 `pnpm security:all` green (summary pasted)
- [ ] F2 Section 08 §23.1 checklist (below) ticked
- [ ] F3 This step's row of section 08 §23 delivered (controls + proof)
- [ ] F4 Security-critical (design 09 §3.4; checked against the label on the PR before any merge, 09 §2.9): the second review round, and `/security-review` with the independent reviewer's cross-check of each finding, recorded above

<!-- 08 §23.1, copied: -->

- [ ] Tests written first; the failing run and the passing run are pasted
- [ ] New table or column → RLS on, matrix rows, `data-inventory.yaml` row (purpose, basis, visibility, retention)
- [ ] New function → `security definer` template, `revoke … from public, anon`, `rpc-matrix.yaml` row, rate limit if user-triggered, idempotency key if repeatable
- [ ] No direct client write added; no `user_metadata`, e-mail or domain in any authorization decision
- [ ] No new permission, SDK or dependency without an ADR (licence, cost, trackers)
- [ ] No secret, real person, phone number, plate or coordinate of a real home in code, fixtures, screenshots or logs
- [ ] Logs and notifications checked for personal data
- [ ] Dossier section and the 08 §2 matrix evidence path updated

### G. Docs

- [ ] G1 Docs per 09 §3.6; generated docs regenerated
- [ ] G2 rcm.yaml evidence paths; docs/steps.md (the step's `status` in docs/steps-status.yaml; from B05 on, not its own `pr:`); CHANGELOG "Unreleased"
- [ ] G3 All strings are i18n keys; key check green

### H. Evidence

- [ ] H1 Demo clip (UI steps) or N/A (backend): link + SHA-256 in evidence/index.md. The iOS simulator video of a native-affecting step is linked in the PR comment that records the lane run; its row (SHA-256, archive place) is added to evidence/index.md in pass 4 of the next step, which names it on this line of its own record
- [ ] H2 Every output above is pasted from a real run

## Phone check (over USB)

<!-- Device, build, what was checked, result. -->

## Notes for the reviewer

<!-- Risks, follow-ups, questions. -->
````

### 2.11 Step issue template and labels

`.github/ISSUE_TEMPLATE/step.yml` fields: Step ID; phase; goal; contents; depends on; done when (checklist); evidence; design references; brief and concept rows; external dependency and default path; security-critical (yes/no). Claude opens the issue when the step starts, copying the step card from §10.

| Label | Meaning |
|---|---|
| `step`, `phase:1` … `phase:5`, `extra:X1` … `extra:X7` | classification |
| `security-critical` | applied by `.github/labeler.yml` (pinned `actions/labeler`) when paths match `supabase/**`, `security/rls-matrix.yaml`, `security/rpc-matrix.yaml`, `infra/keycloak/**`, `infra/caddy/**`, `apps/*/src/**/auth/**`, `packages/wallet/**`, `apps/console/src/**`, `.github/workflows/deploy-*`, `.github/workflows/release.yml`; also added by hand; never removed by Claude. *Amended Sat 17 Oct 2026 (B02a review): also `infra/scripts/**` (the host scripts of §3.4), `.github/**`, `tools/ci/**`, `tools/checks/**`, `**/vitest.config.*`, `security/gitleaks.toml` and `**/.gitleaksignore`: the merge gate itself, which a PR runs in its own copy, so a change to it gets the security review* |
| `e2e` | runs the Android E2E smoke on this PR (§5.2) |
| `ios-lane` | starts the Codemagic iOS lane for this branch |
| `docs:n/a` | escape for the docs-touch gate; needs a one-line reason in the PR body (*S0-163: on the short template's "Labels" line, §2.10, like every label's reason*) |
| `flaky`, `quarantine` | flake policy (§4.11) |
| `blocked:external` | waiting on an external answer (TR steps) |
| `P0` … `P3` | bug severity (§3.5) |

### 2.12 Claude Code project settings (`.claude/settings.json`)

```json
{
  "permissions": {
    "deny": [
      "Bash(git push origin main*)",
      "Bash(git push * main)",
      "Bash(git push * HEAD:main*)",
      "Bash(git push --force *)",
      "Bash(git push -f *)",
      "Bash(git push * --force)",
      "Bash(git push --tags*)",
      "Bash(git tag *)",
      "Bash(gh pr merge*)",
      "Bash(gh release *)",
      "Bash(gh secret *)",
      "Bash(gh variable *)",
      "Bash(gh workflow run deploy-staging*)",
      "Bash(gh workflow run release*)",
      "Bash(supabase db push*)",
      "Bash(supabase secrets set*)",
      "Read(./**/.env)",
      "Read(./**/.env.*)",
      "Edit(./**/.env)",
      "Edit(./**/.env.*)"
    ]
  }
}
```

`.env.example` files stay readable and editable (names and comments only; the `Read`/`Edit` patterns above are written so that B01 proves `.env.example` is still allowed). The deny rules are one of three layers; the hook and the ruleset do not depend on them. Whether deny rules also hold in the student's bypass-permissions mode is [I]; B01 checks it once by attempting a denied command and pasting the refusal. The patterns end `--force ` with a space, so `git push --force-with-lease origin step/...` (the allowed form on a step branch) is not caught, while a plain `--force` or `-f` is.

**Amended Sat 17 Oct 2026 (B01a):** the patterns `Read(./**/.env.*)` and `Edit(./**/.env.*)` above also match `.env.example`, so they would deny the very file B01 must keep editable (Claude Code permission rules have no negation). B01a lists the real environment files instead, for both `Read` and `Edit`: `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.staging`, `.env.production`, `.env.e2e`, `.env.test` and `.env.eas-simulator` (the file `eas-cli` writes). A new environment file name gets its two deny lines in the same PR that introduces it. **Also (B01a review, the student: "Yes, add them"):** until the B02 ruleset exists, these rules and the hook are the only guard, and `--no-verify` skips the hook, so B01a adds `Bash(git push *--no-verify*)`, `Bash(git push *:main*)`, `Bash(git push *refs/heads/main*)`, `Bash(git push *+main*)`, `Bash(git push * --tags*)`, `Bash(git push *refs/tags/*)`, `Bash(git -C * push*)`, `Bash(gh api *merge*)`, `Bash(* supabase db push*)`, `Bash(* supabase secrets set*)` (the CLI is an npm dev dependency, so `pnpm exec supabase …` must be caught too), `Bash(cat *.env)` and `Bash(cat *.env.*local)`. The rules match the whole command line, so a command that merely contains one of these strings as data is refused too; such edits go through a script file. A side effect of `Bash(git tag *)`: listing tags (`git tag -l`) is refused; `git ls-remote --tags` or the GitHub page shows them. **Also (B01a, the Codex review, S0-146):** a dry run proved that `git -c core.hooksPath=… push … HEAD:main` passed every rule above and would have skipped the hook, so B01a adds `Bash(git -c *)`, `Bash(git --config-env*)`, `Bash(git config *alias*)`, `Bash(*GIT_CONFIG*)` and `Bash(*core.hooksPath*)`. These rules match command text, so they stay a speed bump (a script, an alias set elsewhere or an environment variable can still reach git); the ruleset on `main` (§2.9) is the real barrier and is created as early as the student allows. **Also (B01a, review round 2):** Codex showed that a git option before `push` (`git --no-pager push --no-verify …`) passed every rule, so B01a adds `Bash(git *--no-verify*)` (hook skipping on any git command) and `Bash(git -* push*)` (any push behind a git option); a dry run against the local repository proved the first form passed before the change and is refused after it. **Also (S0-148):** `Bash(gh pr merge*)` is removed, because Claude now merges once every check is done; `Bash(gh api *merge*)` stays, so a merge goes only through `gh pr merge`.

---

## 3. Definition of Done: the quality rule as a checklist

### 3.1 The pass loop

Every step goes through these passes in order. The PR is opened as a **draft** at pass 1 and marked "ready for review" only when pass 4 is complete. A failed check sends the PR back to the pass named in the table; the PR's pass log records each round.

**Amended Tue 10 Nov 2026 (S0-163):** no PR exists during the passes. The step record (§2.10) is started at pass 1 on the step branch and holds the pass log. The branch is rebased on `main` before pass 3's `pnpm verify` (§2.9). It is pushed and the PR opened only when pass 4 is complete, and not as a draft. A failed check sends the step back to the pass named in the table, and the record's pass log records each round.

| Pass | What happens | Exit condition | On failure |
|---|---|---|---|
| **1 Build** | Tests written first and shown failing (red output pasted; *S0-163: in the step record*); then the smallest code that makes them pass | Every new test green; no other test red | Stay in pass 1 |
| **2 Self-review** | `/code-review high` on the diff (plus `/security-review` if security-critical); Claude fixes the findings and re-reads the step card and the design sections it implements. *Amended S0-146, S0-162 and Tue 10 Nov 2026 (S0-163): one round by default, `/code-review high` on the diff plus an independent Claude reviewer; every finding is proven with a test or a command before code changes, and is written with its proof in the step record. A second round, on the fixed diff, is required when the step is security-critical (§3.4: a `security-critical` path of `.github/labeler.yml`, the card's header, or the "What counts" list) or when round 1 led to a fix in code that is not a test, a comment or a doc. `/security-review` with the independent cross-check is required only when the step is security-critical. At most two rounds, as before* | No open finding; the diff matches the step's contents and nothing else | Back to pass 1 if behaviour changes |
| **3 Verify** | `pnpm verify` (the full local regression); the compatibility tier of the step (§4.9); the accessibility checks (§4.10); `pnpm security:all`; the step's row of 08 §23 | Every C, D, E and F item of §3.2 ticked with evidence (*S0-163: in the step record, which names the commit `pnpm verify` ran green on. The branch is rebased on `main` before this pass, and both SHAs are recorded after that rebase (§2.9). C2's smoke and D3's iOS lane run only on the PR: the record names the lane the step needs, and the lane's run on the PR closes the item (§2.9)*) | Back to pass 1 (a bug) or 2 (a design deviation) |
| **4 Document and evidence** | Docs per §3.6; generated docs regenerated; `docs/rcm.yaml`, `docs/steps.md` and `CHANGELOG.md` updated; the demo clip | Every G and H item ticked; `ci-ok` green. *Amended Tue 10 Nov 2026 (S0-163): the step record is complete and committed; `ci-ok` leaves this exit and is the merge gate of the next row. From B05 on, pass 4 sets the step's `status` (and `notes`) in `docs/steps-status.yaml`, not its own `pr:`, since no PR exists yet (§1.3). Amended Mon 16 Nov 2026 (B01b realign, audit of Fri 13 Nov 2026): that `status` is `done`, which the squash merge makes true (a step built in parts under one step id, such as B05b or B18, stays `in-progress` until its last part); seven merged steps had been left `in-progress`* | Stay in pass 4 |
| **Pull request and merge** *(added Tue 10 Nov 2026, S0-163)* | The branch is pushed and the PR opened from the short template (§2.10), not as a draft. Claude waits for the `label` job and checks the PR's labels against the step record: if the PR carries `security-critical` and the record did not treat the step as security-critical, the step goes back to pass 2 for the second round and `/security-review` (§3.4). Claude then merges by hand, `gh pr merge <n> --squash`, once the merge rule is met (§2.9; auto-merge only as `CLAUDE.md` step 10 allows). A step that needs a lane that runs only on GitHub (`e2e`, `ios-lane`) is merged only once that lane is green; its run link goes in a PR comment | The newest `pr-checks` run on the head commit has completed with `ci-ok` green, the lane the step needs is green, and the PR is merged (squash). Only then is the step done | Back to the pass the red check belongs to. `pnpm verify` is run again, the step record is updated (its SHAs and green output included) and the branch is pushed again. After any later push (a fix, a rebase because `main` moved, anything else), the PR is merged only once `pnpm verify` is green on the new head, the passes the push needs are redone, the step record is updated, and the `label` job has run on the new head and the PR's labels have been checked against the record again (§2.9). The PR body is not edited. *Amended since 9 Dec 2026: the merge rule is now in `CLAUDE.md` step 10; the merge also needs a clean critique by a reviewer of a different model, and a PR that carries out an unanswered step 2 decision waits for the student's answer.* |
| **Student review** *(S0-148: Claude merges once every check is done)* | ~~The student reads the PR, checks the build on the phone and, for security-critical PRs, holds the line-by-line session~~ *Amended S0-146: the two-model review of pass 2 replaces the student's reading; Claude checks the phone over USB* | ~~The student merges~~ *amended since 9 Dec 2026: Claude merges under `CLAUDE.md` step 10* | Back to the pass the finding belongs to; a new round in the pass log |

UI steps also inherit 07 §12.1's five design review passes (structure, content, visual, accessibility, edge states) for the screens they build: the PR links the canvas artboards and attaches the screenshots (07 §12.7). *Amended Tue 10 Nov 2026 (S0-163): the step record links them.*

### 3.2 The DoD checklist (every step)

The PR template (§2.10) carries this list. Each item is ticked with evidence (a pasted output, a link or a file path) or marked **N/A with a one-line reason**. "Not done" is never allowed at merge.

**Amended Tue 10 Nov 2026 (S0-163):** the step record template (`evidence/steps/TEMPLATE.md`, §2.10) carries this list, and each step's record (`evidence/steps/<step id, lower case>/record.md`) holds the ticks and the evidence. The PR body carries neither. Where a row below says "PR body" or "in the PR", read the step record.

| # | Item | How it is checked | Automated? |
|---|---|---|---|
| **A. Scope** | | | |
| A1 | The step issue carries the step card from §10 | issue link | manual |
| A2 | The diff touches only what the step needs; no drive-by refactor, rename or reformat | review of `git diff --stat` | manual |
| A3 | No new dependency without an ADR, a licence line on the allow-list (amended Wed 7 Oct 2026, ADD-TECH; it was a ban on GPL/AGPL/SSPL in the app or console bundles): OSI-approved licences, plus ODbL-1.0, CC-BY-4.0, CC0-1.0 and OFL-1.1 for data, styles, icons and fonts; copyleft (GPL, AGPL, LGPL) only in tools that are never shipped or in server-side programs used unmodified (PostGIS), never in the app or console bundles; anything else needs an entry in `security/licence-exceptions.yaml` (package, licence, why, where it runs, review date), whose first entry is `@sentry/cli` (FSL-1.1-MIT: a build-time binary that uploads source maps to our GlitchTip, not in the JS bundle; each release becomes MIT two years after it is published). A new external service or host also needs its row in 01 §3.1 and, if paid, a cost row with its justification (the brief: *dépendances à des services commerciaux payants … clairement justifiées*) | `tools/checks/licences.ts` + review | partly |
| A4 | The design sections are followed; a deviation is recorded (ADR or decisions-log) and the design doc updated in the same PR | review | manual |
| **B. Tests (written first)** | | | |
| B1 | Unit tests for new logic and components (Vitest; Jest + RNTL for React Native) | `unit` job | yes |
| B2 | pgTAP for every new table, policy, grant, RPC, trigger and job; matrix rows added and the generated tests in sync | `db` job (`db:test`, `rls:gen --check`, `security/matrix-coverage.ts`) | yes |
| B3 | An integration test for every RPC path the app calls, with persona JWTs on the local stack | `db` job (`int:test`) | yes |
| B4 | A Maestro flow (05 §19.2 id) for every new or changed user-visible flow, added to its suite | the local run's output; nightly | partly |
| B5 | Negative tests: forbidden personas, invalid inputs, boundaries, rate limits, idempotent replay (`p_client_request_id`, 03 §1.4) | same jobs | yes |
| B6 | Golden data change only with a written reason (a changed rule), never to match a wrong result | review of the golden diffs | manual |
| **C. Regression** | | | |
| C1 | `ci-ok` green on the final commit. *Amended Tue 10 Nov 2026 (S0-163): in the step record, `pnpm verify` green on the verified commit (the output and the SHA). `ci-ok` on the PR's head commit stays the merge gate (S0-148); GitHub checks it at merge and it is not pasted* | GitHub check (*S0-163: the pasted `pnpm verify` output, then the GitHub check at merge*) | yes |
| C2 | The latest nightly on `main` is green and not older than the last merge, or this PR ran the E2E smoke (`e2e` label). *Amended Tue 10 Nov 2026 (S0-163): the nightly link goes in the step record. A step that relies on the smoke instead says so in its step record, in advance, and names the `e2e` label in the PR body. The smoke runs only on the PR and `e2e-smoke` is not part of `ci-ok` (§5.2), so the PR is merged only once that run is green on the head commit, and the run link is recorded in a PR comment, not in a new commit (§2.9)* | link (*S0-163: the nightly link in the step record; the smoke's link in a PR comment*) | yes |
| C3 | No test deleted, skipped (`.skip`, `.only`, `todo`, `xit`) or weakened; quarantine only per §4.11 | `tools/checks/no-skipped-tests.ts` | yes |
| **D. Compatibility** | | | |
| D1 | The borrowed Android 11+ phone: the changed screens checked by the student | PR "Phone check" (*S0-163: the step record's "Phone check"*) | manual |
| D2 | Emulator: the changed Maestro flows green | the pasted Maestro output | partly |
| D3 | For native-affecting steps (auth, maps, location, notifications, permissions, build config, a new native module) and at every gate: tier T-std (§4.9), including the iOS simulator lane. *Amended Tue 10 Nov 2026 (S0-163): the local parts of T-std are ticked in the step record in pass 3. The iOS simulator lane can start only once the branch is pushed, so it runs on the step's PR (the `ios-lane` label, named in the PR body and, in advance, in the step record). The Codemagic run is not part of `ci-ok`, so the PR is merged only once the lane is green on the head commit, and the lane link is recorded in a PR comment, not in a new commit (§2.9)* | lane links (*S0-163: in a PR comment*) | partly |
| D4 | Offline and poor-network behaviour of the changed flows (error, retry, queued state, 05 §9) | Maestro airplane-mode flow (Android) or a manual note | partly |
| D5 | The backend change is compatible with the last tagged app build, or `app.min_version` is raised in the same PR (§6.4) | `tools/checks/rpc-compat.ts` | yes |
| **E. Accessibility** | | | |
| X1 | Every interactive element has a role and an accessible name; tests query by role and name | unit tests | yes |
| X2 | Targets ≥ 48 dp; `tokens:test` green; no information by colour alone | 07 contrast test + review | partly |
| X3 | TalkBack pass on changed screens (focus order, labels, announcements) | notes in the PR (*S0-163: notes in the step record*) | manual |
| X4 | Console pages: axe 0 serious or critical; 0 CSP violations (06 §13.3) | Playwright | yes |
| **F. Security and privacy** | | | |
| F1 | `pnpm security:all` green | summary pasted; `static` and `db` jobs | yes |
| F2 | Section 08 §23.1's PR security checklist ticked (it is embedded in the template; *S0-163: in the step record template*) | PR body (*S0-163: the step record*) | manual |
| F3 | The step's row of 08 §23 delivered: its controls and its proof | PR body + tests (*S0-163: the step record + tests*) | partly |
| F4 | Security-critical PRs (§3.4): `/security-review` output attached, the line-by-line session recorded. *Amended S0-146, S0-162 and Tue 10 Nov 2026 (S0-163): the second review round, and `/security-review` with the independent reviewer's cross-check of each finding, recorded in the step record. The step is classified from §3.4's definition during pass 2, and that is checked against the label on the PR before any merge (§2.9)* | PR body (*S0-163: the step record*) | manual |
| **G. Docs** | | | |
| G1 | Docs updated per §3.6; generated docs regenerated and committed | docs-touch + generated-docs drift check | yes |
| G2 | `docs/rcm.yaml` rows updated with evidence paths; `docs/steps.md`; `CHANGELOG.md` "Unreleased" entry. *Amended Tue 10 Nov 2026 (S0-163): from B05 on, the step's `status` in `docs/steps-status.yaml`, not its own `pr:` (§1.3)* | `rcm-check`, docs-touch | yes |
| G3 | Every user-visible string is an i18n key in `en`; `i18next-cli` completeness green | i18n check | yes |
| **H. Evidence** | | | |
| H1 | UI steps: a demo clip of at most 60 s (device or emulator; an iOS simulator video for native-affecting steps), archived and listed with its SHA-256 in `evidence/index.md`. Backend steps: N/A, the pasted test output is the evidence. *Amended Tue 10 Nov 2026 (S0-163): a backend step's output is pasted in the step record. The Android clip (device or emulator) is archived and listed in `evidence/index.md` in pass 4, as before. The iOS simulator video of a native-affecting step comes from the lane, which runs on the step's PR (D3), so it cannot be listed in the committed `evidence/index.md` before the PR exists, and no commit is added to the PR for it (§2.9). It is linked in the PR comment that records the lane run. Its row, with its SHA-256 and archive place, is added to `evidence/index.md` in pass 4 of the next step, which names it in its step record* | index diff (*S0-163: for the iOS video, the PR comment, then the next step's index diff*) | partly |
| H2 | Every output in the PR body is pasted from a real run, never paraphrased (*S0-163: every output in the step record*) | review | manual |
| **I. Merge** | | | |
| I1 | The student has checked the build on the phone and merges (squash). *Amended S0-146, S0-148 and Tue 10 Nov 2026 (S0-163): Claude checks the phone over USB and merges (squash), by hand, once the merge rule is met and `ci-ok` is green on the head commit; when the step needs the `e2e` or the `ios-lane` lane, once that lane is green too (§2.9). No auto-merge was used until 9 Dec 2026* *Amended since 9 Dec 2026: Claude merges per `CLAUDE.md` step 10; since Tue 15 Dec 2026 per its "Landing a pull request".* | merge event | — |
| I2 | If the next nightly on `main` is red, the next PR is its fix or revert (§4.8) | nightly | yes |

### 3.3 Applicability by step type

"●" = required; "○" = only if the step touches that surface; "–" = N/A by default (say so in the PR; *S0-163: in the step record*).

| Item group | Backend / DB | Mobile UI | Console UI | Infra / CI | Docs only | Gate |
|---|---|---|---|---|---|---|
| A Scope | ● | ● | ● | ● | ● | ● |
| B1 Unit | ○ | ● | ● | ○ | – | – |
| B2 pgTAP | ● | ○ | ○ | – | – | – |
| B3 Integration | ● | ○ | ○ | – | – | – |
| B4 Maestro / Playwright | ○ | ● | ● | – | – | ● full suites |
| B5 Negative | ● | ● | ● | ○ | – | – |
| C Regression | ● | ● | ● | ● | C1 | ● |
| D Compatibility | D5 | D1–D4, tier by step | browsers and viewports (§4.9) | ○ | – | T-full |
| E Accessibility | – | ● | ● | – | – | full pass |
| F Security | ● | ● | ● | ● | F2 (no personal data) | ● + scans (§4.14) |
| G Docs | ● | ● | ● | ● | ● | ● |
| H Evidence | H2 | ● | ● | H2 | – | ● tape or clip |

### 3.4 Security-critical PRs

- **What counts** (APP-CONCEPT §2 Workflow names sign-in, database rules and the wallet; this section widens it): sign-in, hooks, identity mapping and roles; any migration that creates or changes a table, policy, grant, function, trigger or job; Realtime and Storage policies; Edge Functions; the wallet (all of X6); the price computation (X3); live location and arrival (core B38a and B38c since S0-58; was X2); console role gates and staff RPCs; host scripts and Caddy configuration; workflows that hold secrets (`deploy-staging`, `release`).
- **Label:** applied automatically by path (§2.11) or by hand; Claude never removes it.
- **Extra requirements:** (1) `/security-review` output attached; (2) the matrix diff shown as a table in the PR body (which cells changed); (3) ~~a line-by-line session with the student, recorded as "Reviewed together on <date>: files …, findings …, resolved in commit …"~~ *amended S0-146: the Codex cross-check of every `/security-review` finding and Claude's check of every Codex security finding, recorded as "Cross-checked on <date>: findings …, evidence …, resolved in commit …"*; (4) the step's pentest cases (08 §25.4) have an automated equivalent in pgTAP or integration tests, or a note saying when they run by hand.
- **Amended Tue 10 Nov 2026 (S0-163):** the label and its rule are unchanged. There is one definition, used everywhere: a step is security-critical when its diff touches a `security-critical` path of `.github/labeler.yml` (§2.11), or its card's header says security-critical (§10.1), or its subject is in "What counts" above. In the last two cases the labeler may not set the label, so Claude sets it by hand when it opens the PR. Such a step always gets the second review round, on the fixed diff, and `/security-review` with the independent reviewer's cross-check of every finding (S0-162). The labeler stays as a cross-check: after the PR is opened, Claude waits for the `label` job, and if the PR carries `security-critical` and the step record did not treat the step as security-critical, the missing second round and `/security-review` are done and recorded before any merge (§2.9). The check is made again after every later push, once the `label` job has run on the new head: a push can add a `security-critical` path, and the labeler only adds labels. The `/security-review` output, the matrix diff table and the cross-check record of items (1) to (3) go in the step record, not in the PR body. The PR body gives the label's reason in one line (§2.10).

### 3.5 Bugs, severity and the known-issues register

| Severity | Definition | Rule |
|---|---|---|
| **P0** | Data exposure, authorisation bypass, money error, crash on a core flow, data loss, or a demo-blocking bug | Stop the line: the next PR fixes it, with a regression test that fails first. No feature step starts while a P0 is open |
| **P1** | A core flow wrong or unusable for some users (small screen, font scale, older Android, landscape), or a WCAG AA failure on a core screen | Fixed before the next gate |
| **P2** | Degraded but workable; cosmetic on a core screen | Fixed in a fix round, or listed in the register |
| **P3** | Cosmetic elsewhere; nice to have | Register |

- Every bug is an issue with its severity label, steps to reproduce on fictitious data, and the environment.
- Every fix PR includes a regression test that fails before the fix (red output pasted).
- Security findings use 08 §25.5 (CVSS v4.0 bands) and 08 §18.4's fix times; they share the same register.
- `docs/sd/known-issues.md` lists every open P2/P3 issue and accepted residual risk (id, severity, component, evidence path, fix PR or reason, owner, date). It feeds the dossier's testing chapter and the TD limitations chapter.

### 3.6 Docs DoD matrix (what must change in the same PR)

**[G]** = enforced by a blocking gate (§9.4).

| Change | Required in the same PR |
|---|---|
| Migration (table or column) | [G] `docs/data-inventory.yaml` rows (`security/inventory-check.ts`) · [G] ERD regenerated · matrix rows if policies change · TD data-model chapter if the model changes |
| RPC, function or job | `COMMENT ON FUNCTION` (feeds the generated RPC catalogue) · `rpc-matrix.yaml` row · pgTAP state and permission tests · TD state-machine section if a state changes |
| RLS, Realtime or Storage policy | [G] `security/rls-matrix.yaml` · the dossier authorisation chapter regenerated · the security-critical session |
| Edge Function | TD API chapter · Deno tests · [G] `.env.example` for any new variable (`env:check`) |
| Screen or flow | [G] i18n keys · accessibility labels · Maestro flow (it also produces the UG screenshots) · UG section · the canvas artboard link |
| Member-visible behaviour: a screen, flow, rule, setting, notification or console page (added Wed 7 Oct 2026, ADD-DOC-FEAT) | [G] its feature's entry in `docs/features.yaml` and the hand-written parts of its FS card (flows, rules, errors); the generated parts refreshed by `docs:gen` (`fs-coverage`, §9.4) |
| Console page | Playwright + axe spec with its `page.screenshot` steps (§9.3) · the AG chapter (was the UG moderator or admin chapter; amended Wed 7 Oct 2026, ADD-DOC-ADMIN) · [G] its FS card |
| Setting (`app_settings` key) | the 06 §11 registry row · TD settings table (generated) · AG settings chapter if editable (was the UG admin chapter; amended Wed 7 Oct 2026, ADD-DOC-ADMIN) |
| Env var or secret | [G] `.env.example` + the configuration reference (CR, generated by `tools/docs/config.ts`; GUCs, compose profiles, Caddyfile variables and build profiles feed it too; amended Wed 7 Oct 2026, ADD-DOC-CONF) · a rotation note in RB-03 if it is a secret |
| Dependency | [G] licence report regenerated · TD dependencies chapter · cost row if paid · ADR |
| Security-relevant change | dossier section · [G] RCM evidence path · the 08 §2 matrix evidence path |
| Operational procedure | runbook (purpose, trigger, steps, verification, rollback) · its row in the DG runbook index · its row in the maintenance calendar if it recurs (DG chapter 15; amended Wed 7 Oct 2026, ADD-DOC-MAINT) |
| Price, vehicle or fuel data (X1, X3) | golden data · source URL, licence and date on every row · TD pricing chapter |
| Wallet (X6) | [G] matrix rows (clients never write `wallet_*`) · pgTAP transition, no-overdraft and journal-balance tests · dossier money chapter · « MODE TEST » on every wallet screen and console page (06 R-14) |
| Live location or arrival (core since S0-58) | [G] no-coordinate checks (02 DM-10, T-GEO-1; the log-grep test PT-LOG-01) · dossier live-location chapter |
| Anything else that affects a doc | [G] docs-touch; the `docs:n/a` label needs a one-line reason |

---

## 4. Testing strategy

### 4.1 Layers and tools

| Layer | What it proves | Tool | Location | Runs in |
|---|---|---|---|---|
| Pure logic | formatting, time helpers, URL builders, schema validation, the generators and checkers in `tools/` | **Vitest** | `packages/*`, `tools/` | `unit` |
| Mobile components and screens | every state (S-LOAD, S-EMPTY, S-ERR, S-OFF, S-PERM of 05 §4), role variants, role and name of every control, i18n keys, with the API mocked | **Jest** via `jest-expo` ~57.0.5 [V, SDK 57 bundled modules] + **React Native Testing Library** 14.x | `apps/mobile/src/**` | `unit` |
| Mobile contract | typed RPC wrappers compile against the generated types (05 §19.1) | `tsc` + the integration suite | `packages/api-client` | `static`, `db` |
| Console components | the same for React DOM (06 §13.2) | **Vitest** + React Testing Library | `apps/console/src/**` | `unit` |
| Tokens | every contrast pair meets its minimum (07 §3) | Vitest (`contrast.test.ts`) | `packages/design-tokens` | `unit` |
| Database | schema, constraints, grants, the persona matrix (generated), RPC state machines, triggers, jobs with the clock passed as `p_now`, privacy invariants | **pgTAP** through `supabase test db` (it runs `pg_prove` against the local stack, each file in its own rolled-back transaction [V, Supabase CLI reference]) with the basejump test helpers (08 §7.3) | `supabase/tests/**` | `db` |
| Edge Functions | request validation, JWT handling, idempotency, outbox dispatch, provider adapters with fakes | **Deno test** (`deno test`, `deno check`) | `supabase/functions/**/*.test.ts` | `db` |
| Integration (API) | the app's real call paths through PostgREST, RPCs, Realtime and Edge Functions with persona JWTs; races; 08 §7.4's HTTP-surface suite | **Vitest** (Node) against the running local stack | `tests/integration/**` | `db` |
| Mobile E2E | whole user flows on a release-like build (05 §19.2) | **Maestro**: Android emulator and physical device; iOS **simulators only** [V, docs.maestro.dev supported platforms] | `e2e/maestro/**` | nightly (Android), iOS lane, local on the PC for every UI PR |
| Console E2E | the built console behind Caddy with the local Supabase stack and Keycloak: pages, CSP (a `securitypolicyviolation` listener fails the spec), axe, storage assertions (06 §13.3) | **Playwright** + `@axe-core/playwright` | `apps/console/e2e/**` | `console-e2e` (PRs touching the console or `supabase/`), nightly (*amended Thu 17 Dec 2026, B18b part 3c: every pull request, as the last steps of the `db` job, with no path rule*) |
| Stack | the production compose boots and passes a smoke script (01 ARCH-12) | `compose-smoke` | `infra/` | weekly, before every release tag |
| Load | the morning peak on the self-hosted staging host only (08 §25.2) | **k6** (container pinned; AGPL tool, not shipped) | `load/k6/` | B101 |
| Security | scans, attack scripts, the pentest | §4.14 | `security/` | per PR, nightly, gates |

Two JavaScript runners on purpose: Jest through `jest-expo` is Expo's supported path for React Native components; Vitest is faster and ESM-native for everything else. Both write JUnit XML for CI.

### 4.2 Tests-first protocol

1. From the step card's "done when" and the acceptance checks of the design sections (01 §18, 03 §8, 04's golden cases, 05's "Accept" lines, 06 §13, 08 §5.12 and §23), Claude writes the tests: pgTAP for behaviour and permissions, integration tests for the API path, RNTL tests for screens, the Maestro flow for the user flow.
2. Claude runs them and shows them failing **for the right reason** (the missing function or behaviour, not a syntax error). The trimmed red output goes in the PR body. *Amended Tue 10 Nov 2026 (S0-163): in the step record, with the SHA of the red test commit.*
3. Then the implementation, until green. A test changes after this point only if the step card or the design was wrong; the change and its reason go in the pass log.
4. For a bug fix, the reproduction becomes a test first.
5. Configuration steps (CI YAML, compose, Caddy) are not test-first by nature; their test is a **canary** that proves the gate fails when it should (B02's planted secret, B03's table without RLS, B10's wrong policy, 01's planted cleartext exception). *Amended Tue 10 Nov 2026 (S0-163): a planted-failure proof ("a planted X turns the check red") is a test in the step, or a local run whose output is pasted in the step record. No pull request is opened only to show a check going red.*

### 4.3 Database tests and the persona matrix

- **Owner:** section 08 §7 owns the personas, the matrix file, the generator and the coverage rules. This section runs them in CI and makes them part of the DoD.
- **Personas** (08 §7.1, seeded by `supabase/tests/fixtures/personas.sql` with fixed UUIDs): `anon`, `U-DRV`, `U-ACC`, `U-REQ`, `U-INV`, `U-PIN`, `U-UNR`, `U-BLK`, `U-SUS`, `U-PAST`, `U-CXL`, `MOD`, `ADM`, `svc`. `packages/test-fixtures/personas.json` mirrors the ids for integration tests and Maestro, and a test fails if the two drift. The fixture rows follow 02 §12.1, including the past trips `T3` and `T4`, the bookings `B3` and `B4` and the `confirmed` no-show `RE1`: Karim Haddad (U-DRV), Maya Khoury (U-ACC) and Léa Azar (U-PAST, whose completed T0 booking earned it) show the Verified mark, RE1 shows that a confirmed no-show does not remove it, and the members with no completed trip (Jad Tannous, U-REQ, among them) show none (identity rules, 2 Oct 2026; S0-38). The sign-in edge personas (`guest.acct1`, `foreign.tenant`, `lookalike`, `no.oid`) live in the Keycloak realm and the hook fixtures (01 §8.2, 08 §5.5).
- **Matrix:** `security/rls-matrix.yaml` (and `security/rpc-matrix.yaml` for functions) in the format of 08 §7.2; `pnpm rls:gen` runs `security/rls-gen.ts`, which writes `supabase/tests/rls/<table>.test.sql`; `pnpm rls:gen --check` fails CI when the generated files are stale.
- **Coverage:** `security/matrix-coverage.ts` fails when a table, a column restriction, a `public`/`svc` function or a Realtime topic prefix exists in the database but not in the matrix files, or the reverse (08 §7.5). `tools/checks/rpc-coverage.ts` fails when a `public` or `svc` function has no pgTAP file declaring `-- covers: <function>`.
- **Mechanical security tests** (03 §8.1 T-SEC-1…4, 02 T-GRANT-1 and T-GEO-1): no `public` function executable by `anon`; every `SECURITY DEFINER` function with `search_path = ''`; no DML grant to `anon` or `authenticated`; no geo or `lat`/`lng` column in `live_sessions` and `arrival_events`.
- **Helpers:** the basejump `supabase_test_helpers` (`tests.create_supabase_user`, `tests.authenticate_as`, `tests.rls_enabled`), the package Supabase recommends [V, 08 §7.3]. They are installed only in local and CI databases, never by a migration that reaches staging or production; [U] the install mechanism (a test-setup file or the CLI seed) is settled in B10, and a production-config check (`security/config-check.ts`) asserts that schema `tests` is absent from staging and production. *Amended Thu 12 Nov 2026 (B10, the student's decision; `docs/decisions-log.md`): the helpers are our own SQL under basejump's names in `supabase/tests/fixtures/helpers.sql`, not the basejump package (no new dependency); they are created inside each test file's transaction and roll back with it, which settles the [U] above (no CLI seed, nothing persists). The matrices take 08 §7.2's concrete form: a `rows` predicate per selector, and a `call` and an `others` code per RPC row.*
- **Time:** job functions take `p_now`; client RPCs use `now()` and fixtures are seeded relative to it; tests never sleep (03 §1.5, research 12 §5.7).
- **Canary:** B10 applies a test-only migration with a deliberately wrong policy on `private.canary`; that run must fail while the main run passes, and both runs are linked in the PR (08 §7.5). *Amended Tue 10 Nov 2026 (S0-163): both runs are local runs, and their outputs are pasted in the step record; no pull request is opened for the failing run.* The runtime target for the pgTAP part is under 6 minutes (08 §7.6).

### 4.4 Integration tests

- `pnpm int:test` runs against `supabase start` locally and in the CI `db` job, on Node 24 with `@cousj/api-client`, so the tests exercise the app's own client code.
- **Tokens:** minted by a test helper **on the local stack only, never on staging** (08 §7.4): `tests/integration/helpers/jwt.ts` signs persona tokens with the local signing key, and the claims come from calling the Custom Access Token hook itself, so the claim shape cannot drift from production. [I: the local CLI's key format (ES256 JWKS, 01 §4 row 3) is read from `supabase status -o env` and confirmed in B09.] The browser sign-in path is covered by Maestro `auth-01`. *Amended Mon 16 Nov 2026 (B01b realign; decisions log): no JWT helper is written. The integration suites sign personas in for real, through Keycloak and GoTrue with PKCE on the local stack (B09's live hook suite, B12's `pnpm int:test` in `tools/`), so the claims come from the real hooks and no test reads a signing key. `tests/integration/helpers/jwt.ts` is withdrawn.*
- **Race tests:** `Promise.all` of 20 accepts on the last seat → exactly one success, 19 `seat_unavailable` (08 PT-BIZ-01); a double tap with the same `p_client_request_id` → one effect (03 §1.4).
- **Realtime:** one test per topic kind (`user:`, `trip:`, `conversation:`, later `live:`), joining as each persona, including after a roster change and after a block (08 §7.4); a token refresh re-authorises the channel (`realtime.setAuth`, PLAN trap F14).
- **Push:** the outbox drained by `notify-dispatch` pointed at a fake Expo Push server (`tests/integration/fakes/expo-push.ts`); 50 retried sends → 0 duplicates.
- **HTTP surface:** 08 §7.4's suite (PostgREST with persona JWTs) catches grant and exposure mistakes pgTAP cannot see, such as a view without `security_invoker`.

### 4.5 End-to-end tests

**Mobile (Maestro)**
- The flows and their lanes are 05 §19.2's table (`auth-01` … `e7-03`). Suites: `suites/smoke.yaml` (the flows 05 marks "PR (A)": `auth-01`, `pin-01`, `pub-01`, `find-01`, `chat-01`), `suites/core.yaml` (every Core flow), `suites/ios-evidence.yaml` (the flows marked A + i), and one suite per extra. A suite only grows; a flow leaves it only by being replaced in the same PR.
- The **e2e build** (05 §18 `e2e` profile: a release bundle, no developer menu, `preferEphemeralSession: true`) runs against **staging**; the About screen footer shows the commit SHA, so every video frame carries its build.
- Two-party flows script the other member through `runScript` HTTP calls to the staging API with that fictitious member's token (05 §19.2), never against production.
- **Campus coverage (campus update of 2 Oct 2026, index S0-30).** Every flow that picks a campus (the "Where to?" card of M11/M22, publishing on M16, finding passengers; 05 adds `home-01`, `find-03` and `map-01` for the new Home and map screens) takes it as the `-e CAMPUS_CODE=<code>` variable (a `campuses.code`, default `CST`), never a hard-coded name. `suites/core.yaml` runs `pub-01` and `find-01` twice: for `CST` and for one Beirut campus (`CSH`, OQ-10 answered Wed 21 Oct 2026); the **campus sweep** at every gate (R4, §4.8) runs `find-01` once for every active campus. Both directions (`to_campus`, `from_campus`) are covered by the core flows.
- Flows never hard-code coordinates or passwords: coordinates come from the seed's named places through `-e` variables; persona passwords are the dev-only values of `infra/keycloak/personas.example.md` (01 §8.2), passed in by the runner.
- Known traps: `setPermissions` pre-grants iOS permissions and hides the prompt, so the location-consent clip taps the prompt instead (PLAN trap F17); Maestro turns Android mock location on only at its first location command, so flows set the start position before sharing starts (trap F33); `setLocation` on Android needs API 31+ and `setAirplaneMode` is Android-only [V, research 12 §5.8]; the `ASWebAuthenticationSession` alert on the iOS simulator (trap F3, settled in B21).

**Console (Playwright)** follows 06 §13.3: the built console behind Caddy, the local Supabase stack and Keycloak; Chromium, Firefox and WebKit; 1280 × 800 and 768 × 1024; axe on each page; any CSP violation fails the spec; storage assertions (no token or personal data in `localStorage`, `IndexedDB`, cookies or URLs).

### 4.6 Test data and fixtures

| Rule | Detail |
|---|---|
| Fictitious only | The brief: *utilisation de données fictives pour le développement, les tests et les démonstrations*. Never a real USJ account (APP-CONCEPT §2 Sign-in) |
| Demo dataset | About 40 fictitious members (students, teachers, PSG: the seed and the tests keep the mix, index S0-18) and about 60 trips, most across Kesrouan, Metn and Beirut, between the member's area and a USJ campus in both directions (APP-CONCEPT §2 Demo data; every USJ campus since the campus update of 2 Oct 2026, S0-30): at least one upcoming trip to or from each of the 9 campuses (02 §14.4), so any campus can be shown. 02 §14 owns the rows; 08 §22 owns the rules. **Screenshots, mock-ups and personas shown to people use student members only** (S0-18). The demo history gives the Verified milestone its cases (index S0-35, S0-38; 02 §14.3 owns the rows, 05 P9): Karim Haddad, Maya Khoury and Léa Azar each have a completed trip, so all three show "✓ Verified" (Léa keeps it after her later confirmed no-show: the mark is kept for good); a new member with no completed trip (Jad Tannous) shows nothing, and so does at least one generated driver with no completed drive, so search shows a driver without the mark |
| Identities | e-mails on the `.test` domains of 01 §8.1 and 08 §5.1; the production config refuses them and the fake tenant ids (01 §1 principle 4) |
| Plates, phones, photos | sentinel `X` plates with a demo badge (research 05 §8.1); no phone numbers anywhere; initials or CC0 illustrations, never AI faces or stock photos (07 §12.4) |
| Determinism | `faker.seed(20270118)`; every time relative to the reset instant, computed in Asia/Beirut; two runs produce byte-identical output (checked in B23) |
| Guard | the demo generator refuses unless `APP_ENV` is `local`, `ci` or `staging` (01 §1 principle 4); `infra/scripts/preflight.sh` refuses seed sentinels in production |
| Reset | `pnpm demo:reset --target staging` runs `infra/scripts/demo-reset.sh` on the host through a key restricted to that one command (§5.7); target under 30 s; before every nightly run and before every demo |
| PII scan | gitleaks custom rules (08 §22.3) over `supabase/**`, `packages/test-fixtures/**`, `e2e/**`, `infra/keycloak/**` and `docs/**` |
| Fixtures | `packages/test-fixtures/`: `personas.json`; `claims.schema.json` (the claims contract of 08 §5.2); `routes/*.json` (precomputed OSRM routes between curated places and every active campus, both directions, PLAN trap F6; was CST only before the campus update of 2 Oct 2026); `fuel/ipt-2026-09-25.json` (a fixture fuel table, marked as fixture); `vehicles/*.json` (X1); `golden/*.json` |
| Demo profile | `app_settings['profile'] = 'demo'` shortens the contest and release windows for a live demo (03 §1.6); a production-config test fails if it is on in production |

### 4.7 Golden values

Golden cases are data, generated into pgTAP against the real SQL functions (the server is the only place a price or an ETA is computed) and into Vitest checks of the UI formatting. `pnpm golden:gen --check` fails CI when the generated tests are stale.

| Set | Owner and ids | File → generated tests |
|---|---|---|
| Pricing | 04 §7.8: G1–G10 and L1–L7, plus 04 §7.10's property test (the driver's total never falls when the ceiling does not bind) | `packages/test-fixtures/golden/pricing.json` → `supabase/tests/golden/pricing_golden.test.sql` |
| ETA | 04 §3.8: ETA-1 … ETA-6 | `golden/eta.json` → `eta_golden.test.sql` |
| Impact | 04 §8.3: I1–I4 | `golden/impact.json` → `impact_golden.test.sql` |
| Routes | 04 §3.9 golden routes (Kaslik exit → CST 20.3 km ± 10 %, Jounieh → CST, Dora → CST), plus one snapshot route per active campus from a seed place in its area, its distance recorded when B23 first builds it and checked within ± 10 % afterwards (campus update of 2 Oct 2026; no value is invented: the first build sets it) | `golden/routes.json` → the routing smoke |
| Time and rules | this section (RU-*, below) and 03 §8.2 T-TIME-* | `golden/rules.json` → `rules_golden.test.sql` |

**Cross-check of the first pricing rows**, recomputed for this section with APP-CONCEPT's formula (seat = max(US$1.00, trip energy cost ÷ (passengers + 0.5), rounded down to US$0.05)), fuel 95 at 142,250 LBP/L (the 25 Sep 2026 IPT fixture), 89,500 LBP per US$, rush hour × 1.14, Kaslik exit → CST 20.3 km:

| 04 id | Car (real-world L/100 km) | Rush hour | Trip energy cost | 1 passenger | 2 | 3 | 4 |
|---|---|---|---|---|---|---|---|
| G1 | Kia Picanto 1.2 AT, 6.88 (ADEME WLTP 5.733 × 1.20) | yes | about US$2.53 | **1.65** | **1.00** | **1.00** | **1.00** |
| G2 | Toyota Land Cruiser 5.7 V8 (2016–2019), 15.68 (EPA 15 mpg) | yes | about US$5.77 | **3.80** | **2.30** | **1.60** | **1.25** |
| G3 | Picanto, off-peak | no | about US$2.22 | **1.45** | **1.00** | **1.00** | **1.00** |
| (extra) | Land Cruiser, off-peak | no | about US$5.06 | 3.35 | 2.00 | 1.40 | 1.10 |

04 uses 6.8796 L/100 km for the Picanto (226,472 LBP); this cross-check used 6.88 (226,486 LBP); the seat prices are identical. The rush-hour rows match PLAN D72 and EG-2.

**Time and rule cases** (`golden/rules.json`), with 03 §1.6's defaults, plus one case per rule with a changed setting to prove the value is read, not hard-coded:

| Case | Rule | Boundary cases |
|---|---|---|
| RU-EXP | request expiry = min(departure − 15 min, created + 12 h); no request or invite within 15 min of departure (03 DL-11; student answer 28 Sep 2026, was 60 min) | created 20 h before → expires at created + 12 h; created 90 min before → expires 75 min later (departure − 15 min); created 16 min before → expires 1 min later; created 14 min before → `too_late` |
| RU-HOR | horizon 7 days; publish lead 30 min (`trip.publish_min_lead`, 03 DL-16; student answer 28 Sep 2026); an edit keeps `trip.min_lead` 15 min | now + 7 d → ok; now + 7 d + 1 min → `horizon_exceeded`; publish at now + 29 min → `horizon_exceeded` (`min_lead`); publish at now + 31 min → ok; an edit moving the departure to now + 14 min → refused, to now + 16 min → ok |
| RU-WIN | local departure window 05:00–22:59 (03 DL-6) | 04:59 refused; 05:00 ok; 22:59 ok; 23:00 refused |
| RU-DST | series kept in Asia/Beirut wall time (03 §1.5) | a Mon–Fri 07:25 series: Fri 23 Oct 2026 = 04:25 UTC, Mon 26 Oct 2026 = 05:25 UTC; the week of Sun 28 Mar 2027 likewise |
| RU-HOL | holidays skip occurrences and standing-booking renewals; a holiday row with `campus_id` null applies to every campus, one with a `campus_id` only to that campus (02 §6.2.3; campus update of 2 Oct 2026) | a holiday Monday produces neither; a CSM-only closure skips the CSM series and leaves the CST series of the same day |
| RU-PCX | passenger late cancel (< 2 h) | departure − 2 h 00 min 00 s → free; − 1 h 59 min 59 s → late |
| RU-DCX | driver late cancel (< 12 h) | − 12 h 00 min 00 s → not late; − 11 h 59 min 59 s → late, reason required |
| RU-ABS | « Absent » at pickup + 5 min (03 DL-1, APP-CONCEPT §2), with or without « I'm here » | + 4 min 59 s → `too_early`; + 5 min 00 s → ok |
| RU-CON | contest window 24 h from `received_at` | 23 h 59 min → ok; 24 h 00 min 01 s → `too_late` |
| RU-LATE | late arrival to the campus of the trip: ≤ 5 min nothing; > 5 min 50 % back and a mark; > 15 min full refund (the bands and the mark from B38c, core since S0-58; the refund shares with X6, B85) | 5 min 00 s → none; 5 min 01 s → 50 %; 15 min 00 s → 50 %; 15 min 01 s → 100 % |
| RU-CAMP | one campus and one direction per trip, series and pin, and no crossing (03 DL-18); a closed campus (`active` false) takes no new trip (campus update of 2 Oct 2026, index S0-30). The data-file form of 03 §8.9 T-CAMP-1, -2 and -5, with the same fixture campuses (CST, CSM, CSH, CLN, CLS) | the same pickup pin searched for CST `to_campus` returns no CSM trip and no CST `from_campus` trip; a CSH trip whose route passes CSM is not returned by a CSM search; publishing to a closed campus → `not_found` (campus), and after it is opened the same publish succeeds; a CST trip never lists or invites a CSM pin |
| RU-CHAT | read-only at trip end + 24 h; purged at + 30 days unless under report | 23 h 59 min writable; 24 h read-only; 30 d purged; 30 d with an open report kept |
| RU-RATE | double-blind reveal once both sides have rated, within 7 days; average after 3 ratings | one side → hidden; both → revealed; 2 ratings → no average; 3 → average |
| RU-MATCH | time fit ± 30 min; rank by extra detour, then by time fit | 30 min 00 s in; 30 min 01 s out; equal detour → the closer time first |
| RU-SEAT | seats 1–4; a trip note ≤ 300 characters (03 §4.2), a request note ≤ 200 (03 §1.6) *(Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): 300 for a trip, as 03 and the CHECK have it)* | 0 and 5 refused; a trip note of 300 ok, 301 refused; a request note of 200 ok, 201 refused |

### 4.8 The regression suite

| Level | Contents | When | "Green" means |
|---|---|---|---|
| **R1 PR checks** | `static` (lint, format, typecheck, the security static tools, docs gates, i18n, tokens, licences, PII scan, config guards); `unit` (Vitest, Jest, tokens); `db` (the local stack; pgTAP incl. the generated matrix and golden tests; `db lint`; splinter; coverage, inventory and config checks; types drift; Deno tests; integration and HTTP-surface suites); `console-e2e` as the last steps of `db` (*amended Thu 17 Dec 2026, B18b part 3c: on every pull request, no path rule*) | every push to a ready PR | `ci-ok` green on the final commit |
| **R2 Nightly** | Android Maestro `core` + the shipped extras' suites against staging (after `demo:reset`), API 34 and API 36 on alternate nights; `console-e2e` in three browsers; the log-grep test PT-LOG-01 on staging's logs (08 §19.2); lychee; the docs PDF build; gitleaks on the full history | nightly, if `main` moved | every flow green (quarantined flows reported, §4.11) |
| **R3 Weekly** | `compose-smoke` (the production compose with `APP_ENV=ci` on the runner, with the restore drill, 01 §5.3); the compatibility lane (small screen, font scale 2.0, landscape, system dark mode); the pseudo-locale screenshot run; the iOS simulator lane on `ios-evidence`; the OSRM routing smoke; Trivy on the compose images (08 §18.1); ZAP baseline and API scan on staging, from B50 (moved here from R2 on Wed 7 Oct 2026, ADD-SEC-RECON: one cadence, weekly, as `weekly.yml` already runs it); the `waf-lane`, from B50a (01 §7.4) | Sunday, and before every gate and release tag | every check green; screenshots reviewed |
| **R4 Gate** | R1–R3, the T-full matrix (§4.9), MobSF on the release-candidate APK, testssl, the attack script (`security/demo-attacks.sh`), the TalkBack pass on core screens, zero quarantined flows, the **campus sweep** (`find-01` once per active campus against staging, §4.5; campus update of 2 Oct 2026) | every phase gate and mini-gate | the gate record in `docs/gates/` shows every line green, or accepted with a reason |

*Notes as built, Fri 25 Dec 2026 (B47): `android-e2e` with the suite `sweep` runs the campus sweep on an emulator against the seeded local stack. It does not make R4's sweep line green: that one is against staging.*

**Rule:** a step's regression is green when R1 is green on its final commit **and** the latest R2 on `main` is green (or the PR ran the E2E smoke), and, for a native-affecting step, the latest R3 is green. A red R2 on `main` stops new steps until it is fixed or reverted.

### 4.9 Compatibility matrix

The device list is 05 §17's; this table adds the tier (when each target runs).

| Target | Specification | Tier | How |
|---|---|---|---|
| Borrowed physical Android | Android 11+ (model and version in `docs/devices.md`, B04); kept until February (APP-CONCEPT §2 Devices) | T-min: every UI PR | the student's phone check; the demo device; real push |
| Emulator API 34 (Android 14) | the main automation target; foreground-service type rules | T-min (changed flows, locally) and nightly | Maestro |
| Emulator API 36 (Android 16, the target SDK) | the Google Play target | nightly on alternate nights (05 §17 asks for API 36 and 34 every night; alternating halves the minutes, §5.10) | Maestro. Maestro's install page lists API levels 29, 30, 31, 33 and 34 and announces 35 and 36 [V, docs.maestro.dev quickstart]; B04 checks the pinned Maestro on API 36 and records the result in an ADR |
| Emulator API 26 (Android 8.0, the app's `minSdkVersion` in 05 §18.2) | the oldest version we claim | T-full | manual smoke of the core flows (below Maestro's documented range) |
| Emulator API 33 (Android 13: the notification permission) and API 37 (Android 17) | 05 §17's release-candidate targets | T-full | Maestro where supported, else manual |
| Small screen | 720 × 1280 at the largest display size (about 320 dp wide) (05 §17; 07 DR-5) | T-std and T-full | Maestro screenshots |
| Font scale | 1.0, 1.3, 2.0 (`adb shell settings put system font_scale`) | 2.0 in T-std on core screens (`a11y-01`) | Maestro screenshots |
| Landscape | no orientation lock (07 §9.1, 1.3.4) | T-std (`a11y-02`) | Maestro screenshots |
| System dark mode | v1 is light-only; the app must not break when the phone is in dark mode | T-std | one Maestro run |
| Network | offline (airplane mode, `off-01`), slow (emulator `-netdelay` / `-netspeed`), reconnect | T-std for changed flows; T-full | Maestro; a manual slow-network pass |
| iOS simulator | Xcode ≥ 26.4 (the Expo SDK 57 minimum, research 07 B.1 #5); iPhone 17 on iOS 26.5 and a small device (iPhone SE 3rd generation created with `simctl`, else iPhone 16e at the largest text size) (05 §17). `macos-26` ships iOS 26.2, 26.4 and 26.5 runtimes [V, runner-images README]; Codemagic offers Xcode 26.4–26.6 [V, Codemagic docs] | T-std and T-full | the Codemagic lane, `ios-evidence` suite, video |
| iOS older runtime | the `.app` built on `macos-26`, run on a `macos-15` runner with its newest iOS 18 runtime (05 §17) [I] | release candidates only (B110) | fallback workflow |
| iOS 16.4 (the deployment target) | cannot run on current CI images | — | an accepted limit, stated in the TD (05 §17) |
| Real iPhone | only if USJ provides its Apple team (AT-2) | T-full | TestFlight, real APNs push |
| Console | Chromium, Firefox, WebKit at 1280 × 800 and 768 × 1024 (06 §13.3) | every console PR, nightly | Playwright |

**Tiers:** **T-min** = the phone check + the changed flows on the API 34 emulator (every UI PR). **T-std** = T-min + small screen, font 2.0, landscape, dark mode and the iOS simulator lane (weekly, and in every native-affecting step). **T-full** = T-std + API 26, 33, 36 and 37, offline and slow network, the console matrix, and the iOS older runtime at the release candidate (every gate).

**Declared support** (written in the TD and the UG): Android 8.0+ and iOS 16.4+, with the tested range stated honestly (Android 8.0 manual, 10–17 automated or manual as above; iOS evidence from 26.x simulators, plus iOS 18 at the release candidate).

### 4.10 Accessibility checks (WCAG 2.2 AA)

The criteria and screen-reader patterns are 07 §9 and 05 §14. How they are checked:

| Check | Tool | When |
|---|---|---|
| Role and accessible name on every control; headers; labelled fields | RNTL queries by role and name (every primitive of 05 §4.6 ships an RNTL a11y test) | every UI PR (`unit`) |
| Contrast of every text and UI pair | `tokens:test` (07 §3) | every PR |
| Targets ≥ 48 dp on Android, ≥ 44 pt on iOS | primitive tests + review | every UI PR |
| Dragging alternative for pins (2.5.7, new in 2.2) | `pin-01` (tap and named places, S0-92: no nudge buttons; no `swipe` command) | Core |
| Resize text (1.4.4), orientation (1.3.4) | `a11y-01` font 2.0, `a11y-02` landscape | T-std, gates |
| Error identification and suggestion (3.3.1, 3.3.3) | unit test: every error code of 03 §1.3 has an `errors.<code>` string | every PR |
| Accessible authentication (3.3.8) | review: sign-in is the IdP page in the system browser; paste and password managers work | B08, gates |
| Focus order, status messages (2.4.3, 4.1.3) | TalkBack on the physical phone | every UI PR (changed screens), every gate (all core screens) |
| Console: keyboard-only operation, visible focus, axe | Playwright + axe (06) | every console PR |
| iOS | Dynamic Type screenshots on the simulator (`xcrun simctl ui <device> content_size <size>` [I, checked in B06]); VoiceOver needs a Mac or an iPhone, so it waits for AT-2 | T-std |
| Full pass | 07 §9.3's per-screen protocol, in code | B102 |

### 4.11 Flake policy

- **Deterministic layers never retry:** Vitest, Jest, pgTAP, Deno and integration tests run once. A failure is a bug in the code or the test, fixed before merge.
- **E2E layers** (Maestro, Playwright) get one automatic retry per failed flow in nightly and weekly runs only, never in a PR run used as merge evidence.
  *Note as built (Sat 2 Jan 2027, B27):* the suite `sheets` (by hand only) is never retried: a quiet second run would hide a sheet that vanished (ADR 0036).
- **A flake** is a flow that fails and then passes on the same SHA. On the first flake, an issue labelled `flaky` with both run links is opened the same day.
- **Quarantine** (E2E flows only): the flow is listed in `e2e/maestro/quarantine.yaml` (flow, issue, date); it still runs and reports but does not fail the nightly. At most **2** flows are in quarantine at once; a third stops feature steps until the count is back to 2. **Every gate requires zero quarantined flows** (fix or rewrite, never delete). pgTAP, matrix, golden, security and integration tests are never quarantined.
- **Budget:** the nightly pass rate before retries over the last 20 runs stays ≥ 95 %; below that, the next step is a stability step.
- **House fixes for the usual causes:** time (fixtures relative to the reset instant; `p_now` in jobs); waits (`extendedWaitUntil` on a visible element, never a sleep); animations (off in the e2e build); shared state (`demo:reset` before every run; each flow uses its own personas); network (the app retries, the test does not); emulator cold boot (AVD snapshot cache).

### 4.12 Coverage floors

Coverage is a floor, not a target to game.

| Area | Floor |
|---|---|
| `packages/domain`, `schemas`, `net`, `tools/` | 90 % lines and branches. *Amended Sun 18 Oct 2026 (B02c): in `tools/` a launcher (`main()` or `if (import.meta.main)`, run for real by CI) may carry the one marker `/* v8 ignore next -- @preserve */`, which `tools/checks/coverage-markers.test.ts` refuses anywhere else* |
| `apps/mobile/src/lib` | 90 % lines (05 §19.1) |
| `apps/mobile` components | 60 % lines (flows are covered by Maestro) |
| `apps/console` | 70 % lines |
| Database | every `public` and `svc` function has a pgTAP file (`rpc-coverage.ts`); 100 % of matrix cells (`matrix-coverage.ts`); every state-machine transition of 03 §3 has a test |
| Demo scenes | every scene in `docs/presentation/demo-script.md` has a Maestro flow for its app part and a Playwright spec for its console part (`tools/checks/scene-coverage.ts`; demo script OQ-DS-2) |

### 4.13 Load testing (B101)

- **Scenario:** a weekday morning peak for about 3,000 daily users (PLAN §2.2 Q-F6: 15k accounts, ~3k daily): search and match, request, accept, chat and notification fan-out between 06:30 and 08:30, against the self-hosted staging host only (08 §25.2).
- **Targets:** search p95 < 300 ms; RPC p95 < 500 ms; error rate < 0.5 %; no deadlock; Realtime connections within 01 §12's limits.
- **Evidence:** the k6 summary, the `EXPLAIN (ANALYZE, BUFFERS)` plans of the search and insertion queries (04 §2.8), the host size, in the TD scalability chapter and the DEP clip.
- **Through the WAF (added Wed 7 Oct 2026, ADD-SEC):** the B101 peak run targets the normal hostnames (no WAF), and its measured profile (requests a second, bursts, WebSocket connections) goes into the STI integration sheet (01 §7.4) for USJ's DoS thresholds; a short k6 smoke runs through the `waf-*` hostnames in the weekly `waf-lane` (§5.4). A k6 run is announced to STI and exempted from bot and DoS features if it ever targets USJ's WAF.

### 4.14 Security testing

The tools and their gates are 08 §18.1 and §18.3; the remediation times are 08 §18.4; the pentest is 08 §25. This table says where each runs in CI.

| Tool | Where it runs | Gate |
|---|---|---|
| gitleaks (binary, pinned, checksum) + 08 §22.3's PII rules | pre-commit; `static` (PR range); nightly (full history) | 0 findings |
| Semgrep CE (container, pinned digest): `p/typescript`, `p/react`, `p/secrets`, `p/owasp-top-ten` + custom rules (08 §15.3, 06 R-2/R-5/R-6, the location guard, the coordinate and token logging rules, from X6 the card-data names and the WebView-on-top-up rule), each custom rule proven by a failing fixture in `security/semgrep/fixtures/` | `static` | 0 High and 0 custom-rule hits |
| osv-scanner v2 (`scan source -r .`) + `pnpm audit --audit-level high` | `static`, nightly | 0 High/Critical with a fix available, unless an exception with an expiry exists in `security/exceptions.yaml` |
| Dependabot (npm, GitHub Actions, Docker (*amended Sat 17 Oct 2026, B02b: Docker joins with the first Dockerfile or compose file*); weekly; cooldown 7 days by default and 30 for majors; minor and patch grouped; Expo SDK, React Native and React majors ignored). Cooldown never delays security updates [V, Dependabot options reference] | GitHub | ~~the student merges after CI~~ *amended Sat 17 Oct 2026 (S0-150): Claude merges after the two-model review and full CI, like a step PR*. *Amended since 9 Dec 2026: Claude merges per `CLAUDE.md` step 10; since Tue 15 Dec 2026 per its "Landing a pull request".* *Amended Tue 10 Nov 2026 (S0-163): routine version updates open no pull request (`open-pull-requests-limit: 0` on every ecosystem in `.github/dependabot.yml`; the schedules, cooldowns, groups and ignore rules stay in the file and apply again if the limit is raised). Security updates are not counted by the limit and still open their PRs. In practice they exist for the npm lockfiles only: GitHub raises none for a container image and none for an Action pinned by SHA. A security-update PR follows the step rules (S0-150), with one difference. Nothing is pushed to the bot's branch, so its review record is a PR comment, as before S0-163: the one exception to "nothing in the PR". Claude merges it by hand, like every PR, once it is reviewed and `ci-ok` is green on the reviewed head commit (§2.9). If the ruleset refuses to merge the bot-only branch, as for #58, the change is taken in our own PR and the bot's PR is closed with a comment. Routine updates are taken in one grouped dependency pass per milestone, before each gate (G-F, G-C, G-Q, each G-X, G-FREEZE), in its own PR, with the 7-day release-age rule; `images.lock` and the Action SHA pins are updated by hand in that pass. Its branch is `deps/<gate, lower case>` (`deps/g-f`), its commits and PR carry the footer `Step: <the gate's step id>` (`Step: B22` for G-F; §2.4), and its record is `evidence/deps/<gate, lower case>.md` (`evidence/deps/g-f.md`). The monthly advisory review (ADR 0005) stays, with one line added: it also checks the container images of `infra/compose/images.lock` and the pinned Actions for security releases, and takes one that is a security fix at once, in a `deps/…` PR, without waiting for the gate* |
| zizmor + actionlint | `static` | 0 High (08); house rule 0 medium or above |
| splinter (the SQL behind Supabase's advisors, vendored at a pinned commit; *amended Sun 18 Oct 2026, B03a: fetched at the pinned commit with a SHA-256 check and never copied, since its repository has no licence file*; *amended Sat 26 Dec 2026, B03a: the `db` job keeps the fetched file in the Actions cache, keyed on the pinned commit and SHA-256, restored by every run and saved by a run on main; the SHA-256 is checked on every use; a miss downloads it, 3 tries 30 and 90 s apart, and a file that cannot be had or does not match fails the job*) [V, github.com/supabase/splinter]; WARNs allow-listed with reasons in `security/splinter-allow.yaml`. The Supabase CLI has no `db advisors` command: it is absent from the CLI reference and the request was closed as not planned [V] | `db` | 0 ERROR |
| `supabase db lint` (plpgsql_check) [V] | `db` | 0 errors |
| `security/config-check.ts`, `inventory-check.ts`, `matrix-coverage.ts` | `db` | pass |
| Trivy, pinned to a full commit SHA of `trivy-action` ≥ v0.35.0 (earlier tags were force-pushed to malicious commits, CVE-2026-33634) [V, 08 §18.1] | weekly and when `infra/compose/**` changes | 0 Critical with a fix |
| ZAP baseline (console) + API scan (staging PostgREST OpenAPI) | weekly from B50 (`weekly.yml` `zap`, §5.4) and before every gate and release tag (amended Wed 7 Oct 2026, ADD-SEC-RECON: was "nightly") | blocks the release on High |
| MobSF (container) | release candidates (B50, B99, B110) | no unexplained High |
| testssl.sh | every staging deploy (smoke) and gates | grade A |
| SBOM, CycloneDX | release | artifact. 08 names `@cyclonedx/cyclonedx-npm`; with pnpm, B02 picks a generator that reads `pnpm-lock.yaml` (cdxgen or syft) [U]. *Amended Sat 17 Oct 2026 (B02b): `pnpm sbom`, built into the pinned pnpm (ADR 0004)* |
| `security/demo-attacks.sh` (08 §25.7) | B50 (core cases), each extra's mini-gate (its cases), B99, B111 (the SEC clip) | every attempt refused, output archived |
| The self-pentest (08 §25) | B99 | findings fixed with a retest, or accepted in the register |
| WAF lane (added Wed 7 Oct 2026, ADD-SEC): OWASP Coraza + CRS 4.25 LTS on the `waf-*` hostnames (01 §7.4, 08 §16.6) | weekly `waf-lane` from B50a | detection mode until B99, then blocking mode: PT-WAF-01..06 green |

*As built (Thu 24 Dec 2026, B50a): `waf-lane` is its own workflow, Saturday 13:17 UTC, on the runner's local stack; 01 §7.4 says what it covers.*

`pnpm security:all` runs every local tool of the list (not ZAP, MobSF or testssl, which need a deployed target or a build) and writes `security/reports/<YYYY-MM-DD>/` with each tool's output and a `README.md` (command, commit SHA, date) (08 §25.7). The research 05 §9.2 self-assessment checklist becomes `docs/sd/checklist.md` and is re-ticked at every gate. *As built (Wed 23 Dec 2026, B50 part 1; amended Sun 27 Dec 2026, B100): Trivy is run apart (`node tools/ci/trivy.ts`, ADR 0034), and native-guard is left to CI; each run's `README.md` lists what it does not cover. The checklist comes later.*

---

## 5. CI/CD

### 5.1 Workflow inventory

All workflows live in `.github/workflows/`. Each starts with `permissions: { contents: read }`; a job that needs more asks for it alone. Every `uses:` is pinned to a 40-character commit SHA with the version in a comment, and `actions/checkout` runs with `persist-credentials: false` (08 §18.2). `pull_request_target` is banned. Job names match 01 §5.3 where 01 names them.

| File | Trigger | Jobs | Runner | Purpose |
|---|---|---|---|---|
| `pr-checks.yml` | `pull_request` to `main` (opened, synchronize, reopened, ready_for_review, labeled; *amended Sat 17 Oct 2026, B02a review: and `edited`, so a changed title re-runs the PR-title check; a body edit of a ready PR then re-runs the jobs too, about 4 billed minutes at B02a*; *amended Fri 27 Nov 2026, B02a: `labeled` is removed, since no job reads a label and a label added by hand started the whole run again; it comes back with the first job that reads one (`e2e-smoke`, or the docs check and its `docs:n/a`), together with the list that `gate-wiring.test.ts` pins*; *amended Wed 9 Dec 2026 (CI minutes): an edit that leaves the base branch as it was skips `static`, `unit` and `db` and runs `ci-ok` alone, which checks the live title (moved there from `static`) and passes only when the same head commit passed each job in an earlier run (`tools/ci/ci-ok.ts`); edits have their own concurrency group, so an edit never cancels a run of the code*; *amended Wed 9 Dec 2026 (§2.9): and `workflow_call`, from the nightly only; there `static`, `unit` and `db` run on `main` and `ci-ok`, which needs a pull request, is skipped*) | `static`, `unit`, `db` (with `console-e2e` as its last steps; *amended Thu 17 Dec 2026, B18b part 3c: no path rule*), `e2e-smoke` (label `e2e`), `ci-ok` | `ubuntu-latest` | R1, the merge gate |
| `nightly.yml` | `schedule: '0 0 * * *'` (00:00 UTC = 03:00 Beirut in summer time, 02:00 after 25 Oct: the normal time, because staging on option (a), Oracle, is up 24/7; hosting order of 28 Sep 2026). **Only if Azure** (option b, whose host is off at night, 01 §5.4.1): `'0 18 * * *'` (18:00 UTC = 21:00 Beirut in summer time, 20:00 after 25 Oct: inside its up hours; verifier fix, 28 Sep 2026) + `workflow_dispatch` | `changed`, `nightly-android-e2e`, `console-e2e` (if the console or `supabase/` moved), `log-grep`, `security-deep`; *amended Wed 9 Dec 2026 (§2.9): and `pr-suite`, which calls `pr-checks.yml`, after its `gate` (`tools/ci/nightly-gate.ts`): it runs only when `main` moved since the last green run (lighter option)* | `ubuntu-latest` + KVM | R2 |
| `weekly.yml` | `schedule: '0 4 * * 0'` (Sunday 04:00 UTC = 07:00 Beirut in summer time, 06:00 in winter: the normal time on option (a), Oracle, up 24/7; hosting order of 28 Sep 2026). **Only if Azure**: `'0 6 * * 0'` (Sunday 06:00 UTC = 08:00 Beirut in winter time: `android-compat`, `ios-sim` and `zap` target staging, which option (b) starts at 05:00 UTC; verifier fix, 28 Sep 2026) + `workflow_dispatch` | `compose-smoke`, `android-compat`, `pseudo-locale`, `ios-sim` (calls `ios-sim.yml`), `routing-smoke`, `trivy`, `zap` (from B50), `waf-lane` (from B50a; added Wed 7 Oct 2026, ADD-SEC), `docs-pdf` | `ubuntu-latest` | R3 |
| `main-caches.yml` (*added Wed 16 Dec 2026, B02a*) | `push` to `main` | `gradle` | `ubuntu-latest` | saves main's copy of native-guard's Gradle downloads under `static`'s key when main lacks it, so pull requests and merge groups restore a current copy (§5.9) |
| `android-e2e.yml` | `workflow_call` (inputs `suite`, `api-level`, `profile`, `font-scale`, `orientation`, `dark-mode`) | `run` | `ubuntu-latest` + KVM | the Android emulator lane, reused by the others |
| `ios-sim.yml` | `workflow_dispatch` (input `branch`, `suite`); `pull_request` labeled `ios-lane`; `workflow_call`; `push` to `main` touching `apps/mobile/**` (at most once a week, §5.10) | `trigger` (calls the Codemagic API and writes the build URL to the job summary) | `ubuntu-latest` | starts the iOS simulator lane |
| `ios-fallback.yml` | `workflow_dispatch` only | `eas-sim-build`, `maestro-ios` (`macos-26`), `ios-older-runtime` (`macos-15`, release candidates) | mixed | the fallback lanes (§5.5) |
| `deploy-staging.yml` | `workflow_dispatch` with a git ref; environment `staging` with the student as required reviewer | `build` (console, Edge Function bundle), `deploy` (SSH, restricted command, 01 §5.4.5) | `ubuntu-latest` | promotion to staging |
| `uptime-probe.yml` (free hosting, student answer 28 Sep 2026; verifier fix: listed here) | `schedule: '0 */2 * * *'` on option (a), Oracle, up 24/7 (12 runs; hosting order of 28 Sep 2026); only if Azure, `'0 5-19/2 * * *'` on option (b) (8 runs, inside its up hours in summer and winter time) until G-FREEZE, then `'0 */2 * * *'` as (b) runs 24/7 (wording made unambiguous by the verifier, 28 Sep 2026) + `workflow_dispatch`; environment `staging-probe` (no reviewer: a schedule cannot wait; deployment branches `main` only; amended Thu 17 Dec 2026, B17: its own environment, so the probe never holds the reset or ZAP keys of `staging-e2e`) holds `OPS_HEALTH_TOKEN` and the variables `STAGING_PUBLIC_DOMAIN` and `STAGING_PROBES` (the optional monitors; `idle-margin` is the option (a) idle watch); skipped while `vars.STAGING_DEPLOY != 'on'` | `probe` (the monitors of 01 §14.4; the certificate check in every run and, on option (a), the `idle_margin` check of 01 §5.4.6 in the first run of the day) | `ubuntu-latest` | the watchdog (01 §14.4) |
| `staging-power.yml` (only if Azure: option b; not created while staging is on Oracle, hosting order of 28 Sep 2026) | `schedule: '0 5 * * *'` (start) and `'0 21 * * *'` (deallocate): 07:00–23:00 Beirut in winter time, 08:00–00:00 until 25 Oct; the deallocate schedule is removed at G-FREEZE (01 §5.4.1) + `workflow_dispatch` | `start`, `deallocate` (Azure sign-in through GitHub OIDC, no stored Azure secret) | `ubuntu-latest` | option (b)'s credit plan (01 §5.4.1) |
| `land.yml` *(added Tue 15 Dec 2026, the cloud merge path; decisions-log)* | `issue_comment` created; the job runs only for an `OWNER` comment on a pull request that starts with `/land ` | `land` (`tools/ci/land.ts` checks the exact command `/land <head SHA>` and every merge guard on that SHA through the REST API, then `gh pr merge --squash --match-head-commit`; a refusal is a PR comment) | `ubuntu-latest` | merges from the cloud sessions, which cannot reach GraphQL; no step runs the pull request's code. *Amended Wed 16 Dec 2026 (B02a):* the student's account only (OWNER or MEMBER, by login and id); the merge step alone uses a token of the student's GitHub App `cousj-lander`, minted after the guards pass (an enqueue with `GITHUB_TOKEN` starts no `merge_group` run, #281); reads and refusal comments keep `GITHUB_TOKEN` |
| `eas-android-build.yml` (*added Thu 24 Dec 2026*) | `workflow_dispatch` with a profile; `main` only; environment `eas-build` with the student as required reviewer | `build`: starts one Android build in Expo | `ubuntu-latest` | a free EAS build |
| `demo-reset.yml` (*added Fri 25 Dec 2026, B23*) | `schedule: '17 22 * * *'` + `workflow_dispatch`; `main` only, while `STAGING_DEMO_RESET` is `on`; environment `staging-e2e` | `reset` (SSH with the reset-only key) | `ubuntu-latest` | reloads staging's demo data |
| `release.yml` | `push` of tags `v*` (the student's) | `build` (environment `release`, required reviewer), `publish-draft` (`contents: write`) | `ubuntu-latest` | release assets (§7) |
| `labeler.yml` | `pull_request` | `label` (`pull-requests: write`) | `ubuntu-latest` | the `security-critical` label by path |

### 5.2 `pr-checks.yml`, the merge gate

- **Drafts run nothing.** Every job has `if: github.event.pull_request.draft == false`. *Amended Sat 17 Oct 2026 (B02a review): except `ci-ok`, which runs on every event (`if: always()`) and fails on a draft, since its needs are skipped; a skipped `ci-ok` from a draft run would otherwise stand as a pass on the same commit until the ready run creates its own `ci-ok`. Claude also merges only after the newest `pr-checks` run on the head commit has completed (§8, step 10).* Claude runs `pnpm verify:fast` before every push (the pre-push hook enforces it; *Amended Wed 9 Dec 2026:* the hook runs it, or a narrower scope for docs-only or package-only pushes) and `pnpm verify` before marking a PR ready, so CI minutes go only to ready PRs. *Amended Tue 10 Nov 2026 (S0-163): a PR is no longer opened as a draft, so every PR runs the jobs from its first event; the `draft == false` conditions stay as a guard. Claude runs `pnpm verify` before the PR is opened (the step record names the commit), and no PR is opened only to show a check going red (§4.2), so CI minutes go to finished steps. The PR body is not edited after the PR is opened, so the `edited` trigger of §5.1 no longer re-runs the jobs for a body edit.*
- **One required check.** (*Amended Thu 17 Dec 2026, B18b part 3c: `console-e2e` is not a job of `pr-checks.yml`; `ci-ok` needs `static`, `unit` and `db`, and the console's Playwright run is the last steps of `db`: see the job table.*) GitHub reports a job skipped by a condition as "Success", and a skipped required check does not block a merge [V, docs.github.com, using conditions to control job execution]. So the only required check is `ci-ok`: `if: always()`, `needs: [static, unit, db, console-e2e]`, failing unless `static`, `unit` and `db` succeeded and `console-e2e` either succeeded or was skipped **by its path rule** (the job writes its own "not needed" marker so an accidental skip cannot pass). *Amended Wed 9 Dec 2026 (CI minutes): on an edit that leaves the base branch as it was, `static`, `unit` and `db` are skipped by their condition, and `ci-ok` instead requires, for each job, that the newest earlier run on the same head commit that did not skip it completed with success; a run still going fails it, and that run's own `ci-ok` settles the check when it ends.*
- *Amended Wed 9 Dec 2026 (§2.9, §5.3):* `pr-checks.yml` can also be called (`workflow_call`), by the nightly only. Each heavy job's condition now starts with `github.event_name != 'pull_request' ||`, so on the call `static`, `unit` and `db` run on `main`; on a pull request the draft and edit rules above are unchanged. `ci-ok`'s condition is `always() && github.event_name == 'pull_request'`: on every pull request event it runs as `always()` did, and on the call, which has no pull request, it is skipped (the check there is named `pr-suite / ci-ok`, on the commit the nightly runs on, `main`'s on the schedule: a name the ruleset does not require, and `tools/ci/ci-ok.ts` reads only `pr-checks.yml`'s `pull_request` runs).
- `concurrency: { group: pr-${{ github.event.pull_request.number }}, cancel-in-progress: true }`. *Amended Wed 9 Dec 2026 (CI minutes): the group ends in `-edit` for an edit that leaves the base branch as it was and in `-code` otherwise, so an edit cancels only an older edit's run, never a run of the code.*
- *Amended Wed 16 Dec 2026 (the merge queue):* `pr-checks.yml` also runs on `merge_group` (`checks_requested`), on the commit the queue builds from `main`, the PRs ahead in the queue and this PR. Every job runs there. `ci-ok`'s condition becomes `always() && (github.event_name == 'pull_request' || github.event_name == 'merge_group')`; on a merge group it skips the PR-title step (the PR passed it before it joined the queue) and requires every job to succeed in that run, with no earlier run counting; on any other event `tools/ci/ci-ok.ts` fails. `migrations-immutable` and `migrations-order` take the group's parent, `merge_group.base_sha`, as their base, and gitleaks scans `base_sha..head_sha`. The concurrency group falls back to `merge_group.head_ref`, then to the run id, so queue runs never cancel each other.

*Amended Thu 17 Dec 2026, B18b part 3c: wherever this document says `console-e2e` is a job of `pr-checks.yml` or of `nightly.yml`, or runs only when a path moved, it means these steps at the end of `db`: on every pull request and merge group in Chromium, in three browsers on the nightly's call, with no path rule.*

*Amended Thu 24 Dec 2026 (landing speed): the `db` job is two jobs that run side by side, so wherever this document says `db` runs `int:test` or the canary, it means `integration` (the canary still follows `int:test` there); `db` keeps the rest, `idp:test` included, with a Keycloak of its own. `ci-ok` needs `static`, `unit`, `db` and `integration`; the nightly's `pr-suite` calls all four. `tools/ci/gate-wiring.test.ts` pins which check runs in which job.*

| Job | Timeout | Steps, in order |
|---|---|---|
| `static` | 15 min | checkout (full history for the base diff) → Node 24 + pnpm (store cache) → `pnpm install --frozen-lockfile` → `lint` → `format:check` → `typecheck` → `docs:check` (docs-touch, rcm-check, generated-docs drift, scene coverage) → `env:check`, `cleartext-guard`, `profile-guard`, `stack-parity` (01 §6.5) → `tokens:check` → i18n completeness and banned words → `tools/checks/no-skipped-tests.ts` → `tools/checks/migrations-immutable.ts` → `tools/checks/licences.ts` → gitleaks (PR range, PII rules) → Semgrep (container) → osv-scanner → `pnpm audit --audit-level high` → actionlint + zizmor |
| `unit` | 15 min | install → Vitest (all non-React-Native workspaces, coverage floors, `tokens:test`) → Jest (`apps/mobile`, coverage floor) → JUnit upload |
| `db` | 25 min | install → Deno (pinned) → `supabase start -x vector,logflare,studio` → `supabase db reset` (migrations, the test-helper install, `supabase/tests/fixtures/personas.sql`) → `rls:gen --check` → `golden:gen --check` → `db:test` (target under 6 min for this part, 08 §7.6) → `db:lint` → `db:advisors` (splinter with `security/splinter-allow.yaml`) → `security/matrix-coverage.ts`, `security/inventory-check.ts`, `security/config-check.ts`, `tools/checks/rpc-coverage.ts`, `tools/checks/rpc-compat.ts` → `db:types --check` → `functions:test` → `supabase functions serve` in the background → `int:test` (incl. 08's HTTP-surface suite) (*amended Fri 13 Nov 2026, B13b: the pinned Deno comes from `tools/ci/fetch-tool.ts deno`, and the integration suite starts `supabase functions serve` itself, with a test secret it generates and writes into the Vault for its run only, so no secret lives in the workflow*; *amended Fri 27 Nov 2026, B02a: the canary (`tools/security/canary.ts`) and then `pnpm idp:test` run at the end of this job, on the same stack and in the order of `pnpm verify`; the separate `idp` and `canary` jobs are gone, and `ci-ok` needs `static`, `unit` and `db`*) |
| `integration` *(added Thu 24 Dec 2026)* | 25 min | install → `supabase start -x vector,logflare,studio` → `supabase db reset` → Keycloak → `int:test` → the canary; its own machine and stack, side by side with `db`, which no longer runs these two |
| `console-e2e` | 30 min | only when the PR touches `apps/console/**` or `supabase/**`: the built console behind Caddy, the CLI stack and Keycloak on the runner → Playwright (Chromium on PRs; all three browsers nightly), axe, CSP listener (06 §13.3) (*amended Thu 17 Dec 2026, B18b part 3c: it is not a job of its own: `pnpm e2e:console` runs as the last steps of `db`, on its one stack, on every pull request and merge group in Chromium, and in all three browsers on the nightly's call; the browsers' cache is restored on every run and saved only on `main`; `ci-ok` still needs `static`, `unit` and `db`*) |
| `e2e-smoke` | 45 min | only with the `e2e` label **and** when the PR changes nothing under `supabase/` (staging runs `main`'s backend): `android-e2e.yml` with `suite: smoke`, API 34, against staging. Backend-changing PRs are proven by the Maestro run on the PC (DoD D2) and by the nightly after merge and deploy |
| `ci-ok` | 5 min | the aggregation rule above. *Amended Wed 9 Dec 2026 (CI minutes): checkout → Node from `.nvmrc` (no install) → `tools/ci/pr-title.ts` (moved from `static`: the live title, on every event) → `tools/ci/ci-ok.ts` (the aggregation rule; on an edit that leaves the base as it was, the same head commit's earlier run of each job)* |

### 5.3 `nightly.yml`

| Job | Contents |
|---|---|
| `changed` | Compares `main`'s SHA with the SHA of the last successful nightly (an artifact); later jobs run only if it moved, or on manual dispatch. It also reads the SHA deployed on staging from `ops-health` (01 ARCH-9; header token `OPS_HEALTH_TOKEN`). If `main` changed files under `supabase/`, `apps/console/` or `infra/` that staging does not have yet, the nightly **fails fast** with "staging is behind main: approve `deploy-staging`", so the student's merge routine is merge → approve the deploy |
| `nightly-android-e2e` | `android-e2e.yml` with `suite: core` plus every shipped extra's suite, against staging; API 34 on odd days and API 36 on even days; one retry per failed flow; JUnit, videos, screenshots and `flaky.json` uploaded |
| `console-e2e` | Playwright in Chromium, Firefox and WebKit, when the console or `supabase/` moved since the last run |
| `log-grep` | 08 PT-LOG-01: pulls the last 24 h of staging's Caddy, Postgres and function logs through the restricted reset key's companion command and greps for coordinates, tokens, e-mails and phone patterns (08 §19.2) [I: the exact log sources are 01 §14's]. *As built (Thu 24 Dec 2026, B17):* the host searches its own logs with `infra/scripts/log-scan.sh` and answers with counts only, since the job log is public; off until the variable `STAGING_LOG_SCAN` is `on` (`docs/runbooks/log-scan.md`) |
| `security-deep` | gitleaks on the full history; osv-scanner on the lockfile; zizmor on every workflow |
| `pr-suite` *(added Wed 9 Dec 2026, §2.9)* | calls `pr-checks.yml` (`workflow_call`), so `static`, `unit` and `db` run on `main` every night, the same jobs a pull request runs; `ci-ok` is skipped (no pull request), and the two PR-range checks of `static` (gitleaks on the PR's commits, merged migrations unchanged) compare the run's branch (`main` on the schedule) with itself, an empty range: `security-deep` scans the whole history. It catches two PRs that were each green on an older `main` and break it together (`main` no longer requires branches to be up to date). It runs only when `main` moved since the last green run (lighter option): the `gate` job before it (`contents` and `actions` read, `tools/ci/nightly-gate.ts`) skips it on the schedule only when the newest earlier nightly run on `main` that tested the suite passed `static`, `unit` and `db` on `main`'s current commit; a failed, cancelled or unfinished last run runs it again, a manual dispatch always runs it, and any API error runs it (fail open). At most about 20 min a night, nothing on nights with no merge after a green nightly. A red run on `main` stops the line like a P0 (§2.9, §4.8) |

### 5.4 `weekly.yml`

| Job | Contents |
|---|---|
| `compose-smoke` | 01 §5.3 and ARCH-12: boots the production compose with `APP_ENV=ci` on the runner, applies the migrations, runs `smoke.sh` (a Keycloak persona signs in, publishes, requests, accepts, sends a chat message) and `restore-drill.sh` against the latest staging-shaped dump. Also runs before every release tag |
| `android-compat` | `android-e2e.yml` with `suite: core` on the small-screen profile (720 × 1280, largest display size) at font scale 2.0, then `a11y-02` in landscape, then one run in system dark mode; screenshots uploaded for review |
| `pseudo-locale` | the core screens rendered with the generated pseudo-locale (every string wrapped and about 30 % longer); screenshots uploaded; proves there is no hard-coded string and no layout that breaks on longer text (05 §19.1) |
| `ios-sim` | calls `ios-sim.yml` for `main` with `suite: ios-evidence` |
| `routing-smoke` | restores the processed Lebanon graph from the cache (keyed by the PBF date), runs the golden routes (04 §3.9) and the one snapshot route per active campus (§4.7), and fails outside ± 10 %. It uses the **full** Lebanon graph: 04 §3.9's CI clip (bbox 35.45,33.80 → 35.72,34.05) holds the Beirut and Mar Roukoz campuses but not CLN, CLS, CZB or CZB-TAA (campus update of 2 Oct 2026; OQ-11) |
| `trivy` | Trivy image and config scan of every digest in `infra/compose/images.lock` (08 §18.1) |
| `zap` | from B50: ZAP baseline on the staging console and the API scan on staging's PostgREST OpenAPI (fetched with the secret key inside CI only, 08 §18.1) |
| `waf-lane` (added Wed 7 Oct 2026, ADD-SEC) | From B50a, full profile only (01 §7.4): `android-e2e.yml` with `suite: core` and an `e2e` build pointed at `waf-api`; the console Playwright run (Chromium) with a `waf-console` build; the integration HTTP-surface suite and a k6 smoke against `waf-api`; the `/healthz` probe. Detection mode until B99, then blocking mode; uploads the would-block events (or blocks) and the exclusion list to `evidence/waf/<date>/`. Its minutes (≈ 45 a week [I]) are added to §5.10's budget at B50a |
| `docs-pdf` | `pnpm docs:pdf`, lychee, markdownlint on all docs; counts `TODO(docs)` markers |

*As built, Wed 23 Dec 2026 (B50):* the `zap` row is `web-scan.yml`, Sunday 05:00 UTC. Its `local` job runs ZAP's baseline on the built console and the API scan on a local stack in the runner (not on staging, as 08 §18.1 and the row above say), signed in as a demo persona (the deletion request is left out of the scan, and the run is red if the persona is no longer a member at its end); its `staging` job runs testssl on the console, API, sign-in and tiles hosts and ZAP's baseline on the console. No secret; only counts and grades are printed. The `local` job waits for the variable `WEB_SCAN` on the schedule; the `staging` job runs only while `WEB_SCAN_STAGING` is `on`, by hand too.

*As built, Thu 24 Dec 2026 (B17), `compose-smoke` part 1:* its own file, `compose-smoke.yml`, Saturday 09:17 UTC, by hand and on a pull request that changes it. `tools/ci/compose-smoke.ts` runs the host's own `deploy.sh` on the runner's empty disk with a `.test` domain, then deploys a second time (both run `smoke.sh`), then checks that two clients behind a trusted proxy have their own Auth buckets (PT-RATE-06, first half). `APP_ENV` stays `staging`: preflight accepts only `staging` and `production`. Still to come: the persona flow (sign-in, publish, request, accept, message), the audit address of each client, and the restore drill. The systemd units are installed but none of their services is exercised. *Amended Sun 27 Dec 2026 (B100): the run then removes the stack, checks that `preflight` refuses `idp-dev`, `mockwallet` and `waf` in production, and installs once in production mode on an empty database (USJ's tenant named, a made-up client, no sign-in started). One deploy only, so the console's files are not checked there.*

### 5.5 The iOS simulator lane

No Mac is available, so iOS evidence comes from cloud simulators. An iOS **simulator** build needs no Apple account [V, research 03 §2.2; EAS `"simulator": true`].

**Primary: Codemagic** (250 free macOS M2 minutes a month on a personal account, 500 when read on 21 Sep 2026; free minutes are not available on a Team [V, docs.codemagic.io/billing/pricing, read 21 Dec 2026]). `codemagic.yaml`:

```yaml
workflows:
  ios-sim-lane:
    name: iOS simulator lane
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      xcode: 26.4              # >= 26.4 for Expo SDK 57; the exact choice is recorded in ADR-0003
      node: 24
      groups: [ios_lane]       # secure group created by the student: the staging URL and publishable key (public), OPS token if needed
      vars: { APP_ENV: e2e }
    cache:
      cache_paths:
        - $HOME/Library/Caches/CocoaPods
        - $CM_BUILD_DIR/apps/mobile/ios/Pods
        - $HOME/Library/pnpm/store
    triggering:
      events: []               # never on push: started by ios-sim.yml through the Codemagic API, or by hand
    scripts:
      - name: Install
        script: corepack enable && pnpm install --frozen-lockfile
      - name: Prebuild
        script: cd apps/mobile && APP_ENV=e2e npx expo prebuild -p ios --clean
      - name: Build for the simulator
        script: |
          cd apps/mobile/ios
          xcodebuild -workspace CoUSJE2E.xcworkspace -scheme CoUSJE2E -configuration Release \
            -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build
      - name: Boot, install, test, record
        script: node tools/ci/ios-sim-run.ts --suite "${SUITE:-ios-evidence}" --devices "iPhone 17,small" --record --junit out/junit.xml
    artifacts:
      - out/**/*.mp4
      - out/**/*.png
      - out/junit.xml
      - apps/mobile/ios/build/Build/Products/Release-iphonesimulator/*.app
```

*As built (Thu 24 Dec 2026, B06): the signed-in suite (`ios-signed-in`: sign in, map, search, a trip page) is a second workflow, `ios-sim-signed-in`. Both workflows take the group `ios_lane`. It builds the staging app, not the e2e one, because staging allows that app's sign-in callback. Its first step stops the run, naming what is missing, while a variable is unset or wrong, `infra/compose/staging.plain.env` in the built branch does not allow the staging app's callback, or the server's health check fails (`tools/ci/ios-lane-env.ts`).*

*As built (Thu 24 Dec 2026, B06): the rest of DS-12 is two more suites of the signed-in workflow, `ios-ds12-actions` (arrival on both sides, publish, search, chat) and `ios-ds12-sizes` (large text and the pin on iPhone 17, the core on the small device); the runner calls one flow at a time, each with its persona. On iPhone, publish and search go from the campus at the time the wheels show (`publish/ios-from-campus.yaml`, `find/ios-from-campus.yaml`).*

`tools/ci/ios-sim-run.ts` boots iPhone 17 on iOS 26.5 and the small device (05 §17: iPhone SE 3rd generation created with `xcrun simctl create`, else iPhone 16e at the largest text size), installs the `.app`, records with `xcrun simctl io booted recordVideo`, runs the Maestro suite (CLI pinned, checksum-verified), injects the labelled simulated pushes with `xcrun simctl push` (without an Apple team the videos say "iOS Simulator – simulated notification", research 09 §5), and names every file with the commit SHA; the About screen footer shows the same SHA on camera. (The workspace and scheme names follow the display name that `expo prebuild` produces for the e2e profile [I, confirmed in B06].)

- **Trigger:** `ios-sim.yml` calls the Codemagic builds API with the branch and workflow id, using `CODEMAGIC_API_TOKEN` (a repository secret the student creates) [I: the endpoint and payload are confirmed in B06]. Codemagic reports the build status on the commit [I].
- **When it runs:** after merges that touch `apps/mobile` (at most once a week; a push run counts as that week's run), weekly, on the `ios-lane` label, in every native-affecting step (DoD D3) and at every gate. 05 §17 asks for daily runs on mobile merges; at 250 minutes a month (500 when read on 21 Sep 2026) about six runs fit, so the weekly cap keeps the lane inside the allowance (§5.10). The push trigger is not built; the label gate of `ios-sim.yml` and the missing push trigger are the lane's only guards. A push to a PR that carries `ios-lane` starts a run each time (30 to 45 minutes), so the label goes on when the PR is ready, not before.
- *Amended Wed 11 Nov 2026 (B06; ADR 0003):* the lane as built. Xcode **26.6** (the B06 card), selected and asserted by the first script (`node tools/ci/ios-sim-run.ts --check-xcode 26.6`); scene support stays off. The prebuild runs through `node tools/expo.ts e2e prebuild -p ios --clean`, the build adds `CODE_SIGNING_ALLOWED=NO`, both run with `GIT_COMMIT` set to Codemagic's commit (expo-constants reads `app.config.ts` again during `xcodebuild`, and that run sets the commit the About screen shows), and the runner takes `--app <the build products folder>`; it checks `PrivacyInfo.xcprivacy` first (S0-144), uses iOS 26.5 or else the newest runtime (named in `out/ios/<sha>-summary.json`), and keeps `out/ios/*.mp4`, `*.png`, `*.json` and `out/junit-<sha>-<device>.xml`. No variable group yet (the e2e build reads no value until the app talks to staging). The endpoint and payload are Codemagic's REST API page (`POST https://api.codemagic.io/builds`, header `x-auth-token`, body `appId`, `workflowId`, `branch`, `environment.variables.SUITE`), sent by `tools/ci/codemagic-trigger.ts`; the job reads the token in the `ios-lane` environment (08 P1.8), so the token is held only there, never as a repository secret (08 P1.8 wins over the first text of this section). The first suite is `e2e/maestro/ios-about.yaml` (tag `ios-evidence`: the About stub shows the commit). Not built in B06, recorded in ADR 0003: the push trigger after merges (its two-day cap needs the time of the last real start) and `ios-fallback.yml` (an Expo account, `EXPO_TOKEN` and the EAS CLI). *Amended Wed 23 Dec 2026 (B06):* the e2e build does need the two public `EXPO_PUBLIC_*` values to start, so `codemagic.yaml` gives it fictitious ones until the staging group exists. *Amended Thu 24 Dec 2026 (B06):* the workflow now reads the group `ios_lane` and writes no `EXPO_PUBLIC_*` value itself: `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_IDP_END_SESSION_URL` if Sign out should open the test server's logout page; none is secret, and no token is needed. A step before the install stops the run, without printing a value, when one of the first two is missing, the address is not `https` or the key is not a publishable one, and a second step stops it when staging does not answer `get_public_config` with them, so the lane needs staging up.
- **Trap F3:** the `ASWebAuthenticationSession` consent alert may block Maestro on the simulator. B21 settles it in 01's order: (a) Maestro taps the alert; (b) `preferEphemeralSession` in the `e2e` profile only (05 §18 already sets it); (c) an e2e-only session bootstrap, with a CI check that no `staging` or `production` bundle contains it. The choice goes into an ADR.

**Fallback lanes** (`ios-fallback.yml`, manual only):
- `eas-sim-build`: `eas build --platform ios --profile e2e` (the profile has `ios.simulator: true`, 05 §18.3) on the EAS Free plan (15 iOS builds a month, low-priority queue, 45-minute timeout; Maestro jobs on EAS Workflows are not in the Free plan [V, expo.dev/pricing]).
- `maestro-ios`: a `macos-26` job downloads that `.app`, boots a simulator and runs `ios-sim-run.ts`. `macos-26` has Xcode 26.6 by default and iOS 26.2, 26.4 and 26.5 runtimes [V, runner-images README, image 20260907]. macOS minutes are billed at $0.062 against $0.006 for Linux [V, GitHub billing docs] and are reported by secondary sources to consume a private repository's included minutes at 10× [I]; this job runs only when Codemagic's minutes are gone or Codemagic is down.
- `ios-older-runtime`: the same `.app` on a `macos-15` runner with its newest iOS 18 runtime (05 §17) [I], at the release candidate only (B110).

### 5.6 The Android emulator lane (`android-e2e.yml`)

1. Enable KVM with the udev rule from the `android-emulator-runner` README; hardware acceleration is available on the 2-vCPU standard Linux runners [V, GitHub changelog 2024-04-02].
2. Build the e2e APK: `APP_ENV=e2e npx expo prebuild -p android --no-install`, then `./gradlew :app:assembleRelease` (Gradle cache through the pinned `gradle/actions/setup-gradle`). The e2e build is signed with the debug key and never distributed.
3. `reactivecircus/android-emulator-runner` (pinned SHA): `api-level` from the input, `target: google_apis`, `arch: x86_64`, the profile from the input, `disable-animations: true`, emulator options `-no-window -gpu swiftshader_indirect -noaudio -no-boot-anim -camera-back none`; the AVD snapshot is cached.
4. Inside the emulator script: font scale, orientation and dark mode from the inputs; `pnpm demo:reset --target staging` (through the restricted key, §5.7); `node tools/ci/maestro-run.ts --suite <suite> --retry <0|1> --record --junit out/junit.xml` (each flow records itself with Maestro `startRecording` / `stopRecording`).
5. Upload JUnit, videos, screenshots and `out/flaky.json`; the job summary lists failed and flaky flows with links.

- *As built, Wed 23 Dec 2026 (B21 piece 1):* `android-e2e.yml` (inputs `suite`, `api-level`; started by hand or called, no schedule yet) holds no secret, so it does not target staging: it starts the local stack and the demo data on the same public-repository runner and builds the `development` app (debug, Metro), not the `e2e` release APK. The emulator is created with the runner's own SDK (no third-party action, no AVD cache). `maestro-run.ts` takes `--suite`, `--retry`, `--record` (adb screen recording), `--reset` (the local demo data before every attempt), `--minutes` and `--out`, gives the passenger flows their persona, sets font scale 2.0 for `a11y/font-scale-2`, and writes one JUnit file per attempt. Chrome's data is cleared before every attempt (Keycloak refuses a second persona in one browser). `find/search-request` runs as Rana Nassar and searches the day of the seed's T1 trip (the first day after today that is not a Monday). A flow under which the app crashes is stopped, fails with the crash text and is not run a second time (`maestro-crash.ts`). The flows tagged `manual` (`day-04`, `day-05`) are run by hand (Thu 24 Dec 2026). Not built: `profile`, `font-scale`, `orientation`, `dark-mode`, map tiles, the routing graph.
- *As built, Thu 24 Dec 2026 (B21):* the suite runs as two parts side by side (a matrix of 2; `maestro-run.ts --part 1/2` and `2/2` deal the flows out in turn, so each is in exactly one, and the two flows the run of 24 Dec never reached start them). This run's build alone turns the dev client's floating button off (`COUSJ_E2E_BUILD`, `apps/mobile/plugins/without-dev-fab.ts`): it sat over the chat's menu button. Artifacts are `android-e2e-1` and `android-e2e-2`. The run serves a tiny map of its own (`tools/ci/test-map.ts`, `--map test`), and keeps the API's request lines (time, method, path, status) as `gateway.log`.
- *As built, Thu 24 Dec 2026 (B21 piece 3):* the lane takes `profile`, `font-scale`, `orientation` and `dark-mode`. `weekly.yml` `android-compat` calls it on API 30 (Android 11) three times: `core` on the small screen (720 × 1280, density 360) at font scale 2.0, the `a11y` flows in landscape (`a11y-02`, `a11y/landscape`, at font scale 1.0; `a11y/font-scale-2` at 2.0 as always) and `core` in dark mode. It runs by hand, and on the schedule only while the repository variable `ANDROID_COMPAT` is `on`. Since this piece the artifacts are named `android-e2e-<api>-<profile or full>-<orientation>-<light or dark>-<font scale>-<part>`, and `android-scenes-…` the same way.
- *As built, Thu 24 Dec 2026 (B21, the nightly):* `nightly.yml` calls `android-e2e.yml` (`suite: core`, API 34 on odd days and 36 on even ones) only while the repository variable `ANDROID_NIGHTLY` is `on` (set it once hand runs on API 34 and 36 have passed), whenever its `gate` lets `pr-suite` run; a red Android run makes the next night run again, at that night's API level (usually the other one). A night with it on can take about two hours. `console-e2e` is not a job of its own: the nightly's `pr-suite` already runs Playwright in Chromium, Firefox and WebKit. Not built: the per-extra suites and the start-up time (it needs a release build on a phone).
- *As built, Fri 25 Dec 2026 (B21):* the staging-SHA check of `changed` is the nightly job `staging-behind` (`tools/ci/staging-behind.ts`, environment `staging-e2e`), off until the variable `STAGING_BEHIND_CHECK` is `on`. It counts the three folders and what a deploy builds them with (`packages/` and the root package files) and the demo scripts the host runs (`tools/seed/`), and compares staging with the newest commit of `main` over 90 minutes old, since a landing deploys by itself (nothing to approve), and no job waits on it. `log-grep` is built too.
- *As built, Fri 25 Dec 2026 (B05b):* `profile` also takes `w360` (720 × 1600, density 320: 360 × 800 dp), the gallery's width in 07 §11.6, set as `small` is; `weekly.yml` does not use it. It has run with the gallery flow.
- Private-repository runners have about 2 vCPU and 7–8 GB [I, PLAN X4; 01 §5.3 says 7 GB], so the emulator never shares a runner with a full local stack: the lane always targets staging. (The console and `compose-smoke` jobs do run a stack on the runner, without an emulator.)

### 5.7 Deploy, reset and access to staging

- **`deploy-staging`** follows 01 §5.4.5: a manual `workflow_dispatch` with a git ref; the `staging` environment requires **the student's approval** before any secret is exposed; the runner builds the console and the Edge Function bundle; it connects over SSH as `deploy`, whose key is restricted to `command="/opt/cousj/bin/deploy.sh"`; `deploy.sh <sha>` runs preflight, a pre-deploy backup, the migrations (the pinned Supabase CLI, `supabase db push --db-url` over the Docker network), the functions, the console, `docker compose up -d --wait`, `smoke.sh` (including testssl) and the `current` symlink swap; a failed smoke re-points `current` to the previous release. Migrations are expand-then-contract (01), so a rollback never needs a down-migration.
- **Note as built (Tue 15 Dec 2026, B16b, ADR 0020):** staging deploys are automatic after every change to `main` (a push: every landing is one) until the rc.1 tag, the student's choice of Tue 15 Dec 2026; the `staging` environment keeps its reviewer only until B16c's first deploy, and allows the branch `main` only. Migrations go in with `psql` (ADR 0017), and the merge routine above no longer needs an approval per merge.
- **The merge routine:** after merging a PR that touches `supabase/`, `apps/console/` or `infra/`, the student approves `deploy-staging` for the new `main`. The nightly's `changed` job enforces this (§5.3).
- **Nightly reset** (new; see New names proposed): a second SSH key, held in the GitHub environment `staging-e2e` (deployment branch `main`, no reviewer, because the nightly cannot wait for one), restricted to `command="/opt/cousj/bin/demo-reset.sh"`. `demo-reset.sh` refuses unless the host's `APP_ENV` is `staging`, reloads the demo dataset, and with the argument `logs` prints the redacted last-24-hour log extract for `log-grep`. It can do nothing else. *As built (Thu 24 Dec 2026, B17):* the log search has a key of its own, `STAGING_LOG_SCAN_SSH_KEY` in `staging-e2e`, restricted to `sudo -n /opt/cousj/bin/log-scan.sh`, which can only search the logs; `demo-reset.sh` has no `logs` argument, and the nightly reset was not built then.
  *As built (Thu 24 Dec 2026, B23):* the key is a second line of the `deploy` account, put there by `demo-reset.sh allow-key`; its forced command and its sudo rule are `demo-reset.sh reset`, so it takes no argument. `demo-reset.yml` uses it at 22:17 UTC while the repository variable `STAGING_DEMO_RESET` is `on`. There is no `logs` argument: the log search has its own script and key (above).
- Claude never runs these workflows and never runs `supabase db push` itself (the deny rules of §2.12).

### 5.8 Release workflow (`release.yml`)

On a `v*` tag created by the student, after approval in the `release` environment:
1. `compose-smoke` must be green on the tagged SHA (01 §5.3);
2. build the **staging** APK (05 §18: the signed internal APK), release-signed with the upload key from the environment's secrets (generated and held by the student, listed in the accounts inventory, 05 §18.1);
3. `pnpm docs:pdf` (every deliverable), the licence report, the SBOM, `pnpm security:all` on the tagged SHA;
4. create a **draft** GitHub Release with the APK, the PDFs, the SBOM, the security report archive and the CHANGELOG section. The student publishes it.

*Note as built (Sat 26 Dec 2026, B110):* the workflow is written and has not run yet. A first job refuses a tag that is off `main`, is not `v<version of package.json>`, has no CHANGELOG section for that version, or has no green `compose-smoke` run on its commit (run it by hand on that commit first). The APK is built with no environment, and a separate `sign` job, the only one in the environment `release`, signs it with `apksigner`: it checks out and installs nothing, so no code of the repository or of a package runs next to the upload key. The build also needs the repository secret `GOOGLE_SERVICES_JSON_B64` and the public variables `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_PUBLISHABLE_KEY`, `STAGING_IDP_END_SESSION_URL` and, optionally, `APP_AUTHORS`.

### 5.9 Caching

| Cache | Key | Used by |
|---|---|---|
| pnpm store | `pnpm-lock.yaml` hash | every job (`actions/setup-node` cache) |
| Gradle | Gradle files hash | Android lanes |
| AVD snapshot | API level + profile | Android lanes |
| Playwright browsers | Playwright version (*amended Thu 17 Dec 2026, B18b part 3c: the hash of `pnpm-lock.yaml`, which pins it; one key on every event*) | `console-e2e` (the last steps of `db`) |
| Playwright's system packages *(added Thu 24 Dec 2026)* | `pnpm-lock.yaml` hash; the `.deb` files apt used, saved on `main` only | `db` |
| `splinter.sql` *(added Sat 26 Dec 2026, B03a)* | its pinned commit and SHA-256; saved on `main` only, right after `pnpm db:advisors` | `db` |
| CocoaPods and Pods | `Podfile.lock` hash | Codemagic |
| OSRM graph: the clipped extract for CI (04 §3.9), and the full Lebanon graph for `routing-smoke` (every campus, OQ-11) | PBF date (+ `clip` or `full`) | `compose-smoke` (clipped), `routing-smoke` (full) |
| Docker images | not cached (a multi-GB cache restore is not faster than a pull [I]); digests pinned | `db`, `console-e2e`, `compose-smoke` |

*Amended Tue 15 Dec 2026 (the repository's 10 GB cache quota, where each pull request run's own entries evicted main's): a pull request run only restores (`actions/cache/restore`, so it reads main's copy); a run on main that is a schedule, a manual dispatch or a push saves (`actions/cache/save`, after the step whose output it keeps, when the exact key was missed). The pnpm store is cached in `.github/actions/setup-pnpm` with these two actions, not `setup-node`'s cache. A cache added later follows the same rule; `tools/ci/gate-wiring.test.ts` checks every workflow and composite action for it.*

*Amended Wed 16 Dec 2026 (the merge queue's first run restored a Gradle cache from 10 Dec, and Maven Central answered HTTP 429): `main-caches.yml` saves main's Gradle cache after each push to main, under `static`'s exact key, since the nightly skips the nights when main has not moved. native-guard's Gradle reads Maven Central through Google's mirror (`tools/checks/gradle/maven-central-mirror.init.gradle`: only the URL of each Maven Central repository changes, so its content filters still hold) and retries a refused download 5 times, 2 to 16 s apart.*

*Amended Wed 16 Dec 2026 (auth.docker.io answered HTTP 429 to the static job's Semgrep pull): `tools/ci/semgrep.ts` pulls the pinned image itself, by its digest, through mirror.gcr.io (Google's public cache of Docker Hub) first and Docker Hub after, retried 3 times 10 to 60 s apart, and runs it with `--pull=never`; docker checks the digest on every pull, so the pin still names the content. `tools/ci/fetch-tool.ts` retries a download that answered a 5xx or a 429, or whose connection failed, 3 times 5 to 45 s apart; a 404 fails at once and the SHA-256 check is unchanged.*

### 5.10 Minute budgets

Estimates are [I]; B02, B06 and B21 measure the real figures, and the TD's CI chapter records them. 01 §5.3 estimated about 1,300 Linux minutes for its four jobs; the lanes this section adds (console E2E, the compatibility lane, the pseudo-locale run, Trivy, ZAP, the docs build) bring the total higher.

| Consumer | Billed minutes per run [I] | Runs a month [I] | Minutes |
|---|---:|---:|---:|
| `static` + `unit` + `db` + `ci-ok` on ready pushes | 6 + 5 + 10 + 1 = 22 | ~38 (≈ 25 PRs × 1.5 ready pushes) | ~840 |
| `console-e2e` on console or database PRs | 12 | ~15 | ~180 |
| `e2e-smoke` (label only) | 20 | ~5 | ~100 |
| `labeler`, PR title | 1 | ~60 | ~60 |
| Nightly (Android ~30, security ~3, log-grep ~1) | ~34 | ~20 (only when `main` moved) | ~680 |
| Nightly `console-e2e` (only when the console or the database moved) | ~10 | ~8 | ~80 |
| Weekly (`compose-smoke` ~20, compatibility ~30, pseudo-locale ~5, routing ~5, Trivy ~5, ZAP ~5, docs ~5) | ~75 | ~4.3 | ~325 |
| `deploy-staging` | ~5 | ~20 | ~100 |
| `uptime-probe` (every 2 h: 24/7 on option (a), Oracle; only if Azure, inside option (b)'s up hours; free hosting, student answer 28 Sep 2026, hosting order of 28 Sep, 01 §14.4) | 1 | ~360 on (a); ~240 only if Azure | ~240–360 |
| `staging-power` (only if Azure, option b: start 07:00, deallocate 23:00 Beirut, 01 §5.4.1) | 1 | 0 on (a); ~60 only if Azure | 0–60 |
| **GitHub Linux total** | | | **~2,725 of 3,000 (GitHub Pro) on option (a)** (~2,665 only if Azure): tight; the first lever is `uptime-probe` every 4 h (≈ −180 on (a)), then the alternate-night rule below |
| Codemagic iOS lane (250 a month; 500 when read on 21 Sep 2026) | ~30 warm, ~45 cold | ~6 (weekly ≈ 4.3, plus the label and the gates): one cold and five warm; six cold runs would be 270, and every push to a labelled PR is another run | ~200 of 250 |
| EAS iOS simulator builds (fallback) | — | 0–3 | of 15 builds |

- **Alerts:** the student reads the GitHub and Codemagic usage pages at the Sunday review. Above 70 % of the month's quota by mid-month: the nightly Android lane runs every other night, `android-compat` every other week, and the iOS lane at gates only (it is already weekly).
- *Amended Wed 9 Dec 2026 (§2.9):* the nightly's `pr-suite` runs only when `main` moved since the last green run (lighter option; its `gate` job, §5.3): at most about 20 min a night, nothing on nights with no merge after a green nightly (at most about 600 minutes a month), the price of merging a PR that is behind `main` without a new run. The gate itself takes about a minute a night.
- **Without GitHub Pro** (the Student Pack still pending) the quota is 2,000 minutes [V]: the nightly lane every other night from the start, and `android-compat` every other week.
- Standard runners are free on public repositories [V], and the repository is public (APP-CONCEPT §2), so they cost nothing.

### 5.11 CI hardening

- 08 §18.2 in full: SHA-pinned `uses:`, least permissions, `persist-credentials: false`, no `pull_request_target`, no untrusted code with secrets, the release workflow in a protected environment, digest-pinned images.
- `pr-checks.yml` needs no secret at all: `db` and `console-e2e` run a local stack on the runner.
- Secrets live only in GitHub **environments** (`staging`, `staging-e2e`, `release`) whose deployment branches are `main` (and `v*` tags for `release`); `staging` and `release` need the student's approval.
- Tool binaries (gitleaks, osv-scanner, actionlint, Maestro, Deno; *amended Sat 17 Oct 2026, B02a: and zizmor; the installer is `tools/ci/fetch-tool.ts`; pnpm comes through Corepack, which checks the `packageManager` hash, so the pnpm store is cached with `actions/cache` rather than `setup-node`'s cache of §5.9, ADR 0001*) are downloaded by version with a SHA-256 check from `tools/ci/versions.json`; containers (Semgrep, ZAP, MobSF, Trivy, ~~the SBOM tool,~~ pandoc, mermaid-cli, k6, Keycloak, OSRM; *amended Sat 17 Oct 2026, B02b: the SBOM tool is `pnpm sbom`, no container, ADR 0004*) are pinned by digest.
- On any suspected compromise, every CI token is rotated at once, not one by one (research 05 §7.3, the Trivy lesson); RB-03 lists them.

### 5.12 Secrets and variables held by CI (names only; every value is created by the student)

The host and service secrets are 01 §6.3's inventory. CI holds only these:

| Name | Where | Used by |
|---|---|---|
| `STAGING_SSH_KEY`, `STAGING_HOST`, `STAGING_KNOWN_HOSTS` | environment `staging` | `deploy-staging` (key restricted to `deploy.sh`) |
| `STAGING_RESET_SSH_KEY` (+ the same host variables) | environment `staging-e2e` | nightly reset (key restricted to `demo-reset.sh reset`), `demo-reset.yml` |
| `STAGING_LOG_SCAN_SSH_KEY` (+ the same host variables) *(as built, B17)* | environment `staging-e2e` | `log-grep` (key restricted to `log-scan.sh`) |
| `OPS_HEALTH_TOKEN` | environment `staging-e2e` | the nightly `changed` job (01 §6.2) |
| `OPS_HEALTH_TOKEN` (same value) | environment `staging-probe` | `uptime-probe` (01 §14.4; amended Thu 17 Dec 2026, B17) |
| `STAGING_SECRET_KEY` | environment `staging-e2e` | the ZAP API scan's OpenAPI fetch (08 §18.1) |
| `CODEMAGIC_API_TOKEN`, `CODEMAGIC_APP_ID` (variable) | repository (*amended Wed 11 Nov 2026, B06: the token only in the environment `ios-lane`, never a repository secret, no reviewer, every branch, which the `trigger` job reads, 08 P1.8; the variable stays repository-wide*) | `ios-sim.yml` |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_IDP_END_SESSION_URL` (optional; none of these three is secret), and for the signed-in run `MAESTRO_PERSONA_PASSWORD` (a member persona) | the Codemagic app's variable group `ios_lane` (added Thu 24 Dec 2026, B06) | `codemagic.yaml` |
| `EXPO_TOKEN` | environment `eas-build` (*amended Thu 24 Dec 2026*) | `eas-android-build.yml` (and `ios-fallback.yml` if written) |
| `ANDROID_UPLOAD_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | environment `release` | `release.yml` |
| `GOOGLE_SERVICES_JSON_B64` *(added Sat 26 Dec 2026, B110)* | repository secret | `release.yml`, the build job |

Every variable any code reads is listed in its `.env.example` (01 §6.2) with a comment; `env:check` fails otherwise. Claude never reads or writes a real `.env`.

---

## 6. Environments and promotion

### 6.1 Environments (section 01 §5 owns them)

| | `local` | `ci` | `staging` | `production` |
|---|---|---|---|---|
| Purpose | daily development on the student's PC | R1–R3 checks | shared test, E2E target, jury demo | USJ's real service after adoption |
| Where | Windows 11 + WSL2 + Docker | GitHub-hosted Ubuntu runners (ephemeral) | one free host (01 AR-2, §5.6.3; student answer 28 Sep 2026; hosting order of 28 Sep: Oracle first): an Oracle Cloud Always Free A1 (full profile, 24/7), else an Azure for Students VM (lean profile, on the timer), EU; else the student's PC behind Tailscale Funnel, the demo backup | USJ infrastructure (STI decides) |
| Supabase | CLI local stack | CLI local stack; the production compose in `compose-smoke` | the self-host compose (vendored, pinned) | the same compose |
| Identity | Keycloak `usj-dev` | Keycloak `usj-dev`; minted tokens in integration tests | Keycloak `usj-dev` and, from AT-1, our Entra test directory (01 §8.3) | USJ Entra only |
| Data | the deterministic fictitious seed | seed + fixtures | the fictitious demo dataset + `demo:reset` | real members |
| Wallet (X6) | MockWallet | MockWallet | MockWallet, « MODE TEST » | a licensed partner, or off (kill switch) |
| App build profile (05 §18) | `development` | `e2e` (built in CI) | `e2e` (tests), `staging` (phone, jury) | `production` |
| Deployed by | the developer, locally | GitHub Actions | `deploy-staging`, approved by the student | STI, following the deployment guide |

Staging is the same self-hosted stack as production (01 AR-1): it never pauses, and it proves the deployment path every day. It lives at least until Sun 28 Feb 2027 (01 §5.1).

### 6.2 Promotion rules

1. **Code:** PR → `main`, merged by the student. Nothing reaches `main` any other way. *Amended since 9 Dec 2026: Claude merges per `CLAUDE.md` step 10; since Tue 15 Dec 2026 per its "Landing a pull request".*
2. **Migrations** are forward-only and expand-then-contract (01 §5.4.5); a merged migration file never changes (`migrations-immutable.ts`), and versions are unique and only grow (`migrations-order.ts`: a new file's version must be after the newest on the base branch); a migration that re-creates or comments on an existing function names the version it copied (`-- replaces:`, checked by the same script; `supabase/migrations/README.md`). Path: local (`db:reset`) → CI (`db`, `compose-smoke`) → staging (`deploy-staging`, approved) → production (STI, following the DG). A failure stops the chain at that environment.
3. **Rollback** is a new forward migration, or the pre-deploy dump that `deploy.sh` takes (01 §13.3). Staging data are fictitious; only the student resets staging.
4. **Edge Functions and the console** deploy in the same `deploy-staging` run, after the migrations.
5. **Mobile builds are not deployed:** `e2e` builds are CI artifacts; `staging` APKs are built at release tags (§7) and installed on the phone by the student; iOS simulator builds come from the lane; TestFlight only after AT-2. **No over-the-air updates** in any profile (05 §18.1; EAS Update code signing is a paid feature [V, research 05 §9.1]).
6. **Settings:** defaults come from migrations (`app_settings` rows, 03 §1.6); per-environment values (a feature flag turned on after its mini-gate, `profile = demo` on staging) are set by an admin in the console through the audited `admin_update_settings`, never by a migration. Environment identity inside Postgres (`app.env`, the allowed tenants) is set by `deploy.sh`, not by `app_settings` (01 §6.1).
7. **Secrets** are set per environment by the student (01 §6.4) and rotated per RB-03.

### 6.3 Build profiles and app identifiers

| Profile (05 §18) | Identifiers (01 §7.3) | Scheme | Backend | Distribution |
|---|---|---|---|---|
| `development` | `app.cousj.dev` | `cousj-dev` | local, via the single `sslip.io` issuer host (01 §5.2.3, PLAN trap F4) | development build on the PC |
| `e2e` | `app.cousj.dev` (05: `e2e` shares the development identifiers) | `cousj-dev` | staging | CI artifacts only |
| `staging` | `app.cousj.staging` | `cousj-staging` | staging | signed APK at release tags; iOS simulator builds; TestFlight only after AT-2 |
| `production` | `lb.edu.usj.cousj`, reserved for USJ's store accounts and never built in a personal account (research 07 A.2 #9) | `cousj` | production | USJ's stores |

The development and staging identifiers are 01's (`app.cousj.dev` / `app.cousj.staging`), now also in 05 §18; `lb.edu.usj.cousj` is reserved for production builds in USJ's store accounts (resolved by the integration pass; Open questions OQ-2).

### 6.4 App and backend compatibility

- The RPCs are the contract between the app and the database. `tools/checks/rpc-compat.ts` compares the `public` function signatures and the generated types with the last tag; removing a function or changing its arguments or result fails CI unless the same PR raises `app.min_version` (the public setting read at start-up, 05 M10 "update required") and carries `BREAKING CHANGE:`.
- Prefer additive changes: a new optional argument with a default, or a new function.
- Once a `staging` APK is in a juror's hands (after B114), breaking changes are not allowed at all.

---

## 7. Release and versioning

### 7.1 Version scheme and gate tags

One product version (SemVer) for the app, the console and the backend, kept in the root `package.json` and read by `app.config.ts` (05 §18.2's `version`). Tags are annotated and created by the student; `compose-smoke` must be green on the tagged SHA.

| Tag | At |
|---|---|
| `v0.1.0` | G-F, end of Phase 1 (B22) |
| `v0.2.0` | G-C, core complete (B48) |
| `v0.3.0` | G-Q, the core quality gate passed (B55) |
| `v0.4.0` … `v0.10.0` | the mini-gates of X1 … X7 (B60, B67, B73, B77, B80, B88, B97) |
| `v1.0.0-rc.1` | code freeze (B110) |
| `v1.0.0` | submission (B114) |
| `vX.Y.Z` patch | any fix release between gates (for example a new staging APK for the phone) |

### 7.2 Build numbers

Android `versionCode` and iOS `buildNumber` = `git rev-list --count HEAD` on `main` at build time (monotonic on a linear history), passed as `BUILD_NUMBER`. With EAS builds (the fallback lane), `appVersionSource: remote` (05 §18.3) manages them instead. The About screen shows the version, the build number and the short SHA.

### 7.3 CHANGELOG

`CHANGELOG.md` in the Keep a Changelog format (Added, Changed, Fixed, Security, Removed). Every PR adds a line under "Unreleased" (docs-touch accepts it). The version-bump PR before a tag moves the lines under the new version.

### 7.4 Release checklist (`docs/runbooks/release.md`)

1. The gate record is green (`docs/gates/<gate>.md`).
2. The version-bump PR (`chore(release): vX.Y.Z`) with its CHANGELOG section is merged, and staging runs that SHA.
3. The student creates and pushes the annotated tag.
4. The student approves `release.yml`.
5. Check the draft release: the APK installs and signs in on the borrowed phone; the PDFs open; the SBOM and the security report are attached.
6. The student publishes the release; the APK's SHA-256 goes into `evidence/index.md`.

---

## 8. The repository `CLAUDE.md` (full proposed content)

**Amended Fri 27 Nov 2026 (the student's decision; decisions log):** the live `CLAUDE.md` now carries the step loop the student approved on Fri 27 Nov 2026 (the order of work, the free-memory check, the three sizes of change, `pnpm verify:fast` locally with `ci-ok` as the proof, the pull request's description in place of the step record, and the merge rule). The copy below is the loop of Tue 10 Nov 2026 and is kept as history. Where this section, or another section of this document that describes that earlier loop, differs from the live `CLAUDE.md`, the live file is the rule. This document is brought in line after the feature freeze (Thu 31 Dec 2026).

Written in B01. It is short on purpose: it points to the design for detail and states what Claude must never get wrong.

**Amended Tue 10 Nov 2026 (S0-163):** the copy below is rewritten to the lean step loop, because it is an instruction, not history: the step loop (items 4 and 6 to 10), the "Never fake a result" rule (it now names the step record), the `pnpm verify` row, "Commits and pull requests" and the 600-line item of the stop list. Item 6 also takes S0-162's independent Claude reviewer. No hard rule is removed or weakened. The live `CLAUDE.md` is rewritten to the same rule in the same change.

**Amended Mon 16 Nov 2026 (B01b realign; S0-166, the student's decision of Mon 16 Nov 2026):** items 1 and 8 of the step loop below follow the live `CLAUDE.md`: the step order is flexible and work runs in parallel where the pieces do not interfere (§1.1), and pass 4 sets the step's `status` to `done`. The live file's later additions (the Expo overrides of B04b, the B09 exception note, the "from Bnn" marks on the commands) are not copied here; the live `CLAUDE.md` is the one Claude reads.

````markdown
# CoUSJ: instructions for Claude Code

## What this repository is
CoUSJ is a closed carpool app for the USJ community (students, teachers and PSG staff), built for the USJ student
competition (the brief: `docs/concept/00-brief-verbatim.md`). Version 1 covers trips between a member's area (a
pin) and any one USJ campus, to it or from it, including repeating commutes; no campus-to-campus trips and no free
destinations. The `campuses` table holds the list, so opening or closing a campus is configuration, not code. It
looks like a taxi app but works as a carpool: a passenger only joins trips drivers already make, and a driver is
never dispatched. Everything is in English (the app, the docs, the code), except the French parts of the docs that
design 09 §9.4 requires: the bilingual docs index, each PDF's French « Synthèse », the member quick-start and the
FR/EN glossary. Every visible string is an i18n key so French and Arabic can be added later. A solo student builds it
with you as the AI pair.
This is a personal project: workflows, commands and files from other projects or from an employer do not apply
here and must never be copied in.

## Sources of truth, highest first
1. `docs/concept/00-brief-verbatim.md`: the brief.
2. `docs/concept/APP-CONCEPT.md` (v2): every product decision.
3. `docs/design/`: the technical design. 01 architecture (environments, hosts, identifiers, secrets), 02 data
   model (table, column, enum and policy names), 03 domain logic (RPC behaviour, settings keys, error codes, time
   rules), 04 matching, maps and pricing, 05 mobile app, 06 console, 07 UI design system, 08 security and privacy,
   09 engineering workflow (this process and the step sequence).
4. `docs/steps.md`: the ordered step list and the current step.
5. `docs/presentation/demo-script.md`: the acceptance spec for the demo.
When two sources disagree, the higher one wins. Tell the student and propose the design fix in the same PR.

## The step loop: how every change is made
1. Take a step from `docs/steps.md`. The step order is flexible, based on the project and the scope decided. Work
   runs in parallel as much as possible when the parallel pieces do not interfere with each other: different files,
   each lane in its own git worktree and step branch, and the one shared local database used by one lane at a time
   (S0-166; the student's decision of Mon 16 Nov 2026).
2. Open the step issue from the step card (design 09 §10). If scope, UX or data is left open, ask the student one
   to four questions before writing anything. Do not invent requirements.
3. Branch `step/<id>-<slug>` from an up-to-date `main`.
4. Write the tests first and run them. Paste the red output (failing for the right reason) into the step record,
   `evidence/steps/<step id, lower case>/record.md`, made from `evidence/steps/TEMPLATE.md` and committed on the
   step branch. It is written while the step is built and holds the red and green outputs, the pass log, the
   review record and the Definition of Done (S0-163).
5. Write the smallest change that makes them pass. Stay inside the step: no drive-by refactors, renames or
   reformatting.
6. Pass 2, one round by default: `/code-review high` on the diff and a second review by an independent Claude
   reviewer (design 09 §3.1, S0-146; Codex until S0-162). Prove every finding with a test or a command before
   changing code, write it with its proof in the step record, then fix it. A second round, on the fixed diff, is
   required when the step is security-critical or when round 1 led to a fix in code that is not a test, a comment or
   a doc. `/security-review` with that reviewer's cross-check is required only when the step is security-critical. A
   step is security-critical (design 09 §3.4) when its diff touches a `security-critical` path of
   `.github/labeler.yml`, or its card's header says security-critical, or its subject is in the list under "Commits
   and pull requests". At most two rounds (S0-163).
7. Pass 3: rebase the branch on `main` first, then `pnpm verify`, the step's compatibility tier, the accessibility
   checks, `pnpm security:all`, and the step's row of design 08 §23. Write the SHAs of the red test commit and of
   the verified commit in the step record after that rebase.
8. Pass 4: the docs (design 09 §3.6), regenerated docs, `docs/rcm.yaml`, `docs/steps.md`, `CHANGELOG.md`, and the
   demo clip for UI steps. In `docs/steps-status.yaml` set the step's `status` to `done` (the squash merge makes it
   true; a step built in parts under one step id stays `in-progress` until its last part) and its `notes`, not its
   own `pr:`: no PR exists yet, and the squash subject's `(#N)` names it. Finish the step record: every Definition
   of Done item ticked with evidence (or N/A with a reason), the lane the step needs on its PR, if any (`e2e`,
   `ios-lane`), and the commit `pnpm verify` ran green on (the last commit that changes anything but the record and
   the other docs of pass 4).
9. Only once passes 1 to 4 are done locally, push the branch and open the PR from the short template, not as a
   draft: the step, the link to the step record, `Closes #<issue>` and the labels' reasons. Nothing is pasted or
   ticked in the PR body, so it is not edited after it is opened. If the branch is rebased or rewritten after pass 3
   (`main` moved, a rewrite), run `pnpm verify` again and update the SHAs and the green output in the step record
   before the PR is opened or the fix is pushed. Once the PR is open, wait for the `label` job and read the PR's
   labels before merging: if it carries `security-critical` and the step record did not treat the step as
   security-critical, do and record the missing second round and `/security-review` before any merge. Make the same
   check again after any later push: a push can add a `security-critical` path, and the labeler only adds labels.
10. Since 9 Dec 2026 the merge rule lives only in `CLAUDE.md` (step 10; since Tue 15 Dec 2026 "Landing a pull request").

## Hard rules: refuse and ask if a request conflicts with one
- Never push to `main`, never push or create tags, never create a release, never force-push `main`. Merge a PR only
  through step 10 above (S0-148). Force-push only your own step branch, with `--force-with-lease`.
- Never deploy. `deploy-staging` and `release` run in GitHub Actions after the student approves them. Never run
  `supabase db push`, `supabase secrets set` or a deploy workflow yourself.
- Never create, read, edit or print a secret or an `.env` file. Add variable names to `.env.example` only; the
  student sets the values.
- Never fake a result. Every "passed" in a step record or a PR is pasted from a real run. Never delete, skip or
  weaken a test, a policy or a check to get green. Never change golden data to match a wrong result.
- Fictitious data only, everywhere (code, seeds, fixtures, screenshots, clips): the `.test` e-mail domains, the fake
  tenant ids, sentinel `X` plates, no phone numbers. Never use or create a real USJ account; never touch USJ's Entra
  tenant.
- Security testing only against our own `local` stack and our `staging` host, within design 08 §25's rules.
- No new dependency or paid service without an ADR, a licence line and a cost row.
- Never sign up, pay, send e-mails or contact anyone. Draft; the student acts.
- Ask before anything destructive: deleting files outside your change, resetting any database other than local,
  rewriting history.

## Database and security rules
- RLS on every table in every schema we own; `anon` gets nothing; no client INSERT, UPDATE or DELETE on any
  table. Every state change is a `SECURITY DEFINER` RPC with `set search_path = ''`, schema-qualified names, a caller
  check, `revoke all ... from public, anon` and `grant execute ... to authenticated` (design 03 §1.1).
- The caller is always `(select auth.uid())`. Authorisation never reads `user_metadata`, e-mail, UPN or domain.
- No string-built SQL. Dynamic SQL only through `format()` with `%I` and `%L`.
- Table, column, function and policy changes are test-first: rows in `security/rls-matrix.yaml` and
  `security/rpc-matrix.yaml` (the student decides each cell) → `pnpm rls:gen` → pgTAP → migration. Every column gets
  a row in `docs/data-inventory.yaml`.
- Migrations are forward-only, expand-then-contract, never edited after merge: `<YYYYMMDDHHMMSS>_<step>_<slug>.sql`.
- Jobs take `p_now timestamptz`; nothing depends on the session time zone; business time is Asia/Beirut.
- Errors use the design 03 §1.3 codes; every code has an English `errors.<code>` string.
- Never store or log a live-location coordinate. Never log tokens, e-mails, message bodies or coordinates.
- Money (extra 6): integer minor units, the append-only double-entry ledger, MockWallet only, « MODE TEST » on every
  wallet screen and console page, no card field, never a USJ-held balance.
- Prices (extra 3) are computed only by the server. A client never sends a price or a fuel consumption.
- Location: foreground only. No background-location or geofencing API anywhere in the app, the live-location
  module included (08 L-2; the CI guard fails otherwise).

## App and console rules
- Expo SDK 57, development builds; no Expo Go; no over-the-air updates; profiles `development`, `e2e`, `staging`,
  `production` (design 05 §18) with the identifiers of design 01 §7.3; never build `lb.edu.usj.cousj` ourselves.
- Every visible string is an i18n key. Logical styles only (`marginStart`, never `marginLeft`).
- No member role is shown anywhere (the role is stored for console totals only). Another member's full name shows
  in every ride context; only the map chips and the stop list shorten it ("Maya K."). The "✓ Verified" mark is
  a milestone, like Instagram's check: one completed ride, or one drive in which someone rode, and it stays for
  good (a no-show, a report or a sanction never removes it). The server stores it once; a DTO carries only the
  boolean `verified`, and nothing shows when it is false (no "New" tag). USJ membership is plain text ("Signed in
  with a USJ account"), never a badge. Faculty is optional, entered by the member on their own profile, shown to
  riders on the person card only, never on cards. On-screen copy says "USJ community", never "students".
  Screenshots and clips use student personas only.
- Never hard-code a campus: take it from the `campuses` table (`campus_id`, `code`); every trip has exactly one
  campus and one direction (`to_campus` or `from_campus`).
- Colours, type and spacing come only from `packages/design-tokens`; `pnpm tokens:test` must stay green.
- Every control has an accessibility role and name; touch targets are at least 48 dp; tests query by role and name.
- Server calls go through `@cousj/api-client` and are parsed with `@cousj/schemas`.
- The console never writes a table directly (only `admin_*` RPCs), keeps no token or personal data in browser
  storage, and never shows a member's coordinate (design 06 §2).
- Every extra except X2 is behind its `features.*` flag, OFF until its mini-gate passes (X2 is behind the setting `traffic.provider`, `none` by default; S0-58).

## Commands
| Command | Use |
|---|---|
| `pnpm dev:up`, `pnpm dev:down`, `pnpm dev:doctor` | start or stop the local stack (CLI + Keycloak + OSRM + tiles); check the setup |
| `pnpm mobile:dev`, `pnpm android:device` | Expo dev server; install the development build on the connected phone |
| `pnpm db:reset`, `pnpm demo:reset --target local` | reset the local database and demo data |
| `pnpm verify:fast` | lint, typecheck, unit tests, docs and env checks (before every push; the hook runs it) *Amended Wed 9 Dec 2026:* the hook runs it, or a narrower scope for docs-only or package-only pushes. |
| `pnpm verify` | the whole required CI suite, locally (before the PR is opened; the step record names the commit it ran green on) |
| `pnpm db:test`, `pnpm int:test`, `pnpm functions:test` | pgTAP; integration; Deno |
| `pnpm e2e:android -- --suite <name>`, `pnpm e2e:console` | Maestro on the running emulator or phone; Playwright |
| `pnpm rls:gen`, `pnpm golden:gen`, `pnpm db:types`, `pnpm tokens:build` | regenerate after changing their sources |
| `pnpm docs:gen`, `pnpm docs:check` | regenerate and check the docs |
| `pnpm security:all` | every local security tool; report in `security/reports/<date>/` |

## Environment notes: Windows PC, no Mac
- Git Bash or PowerShell. `tools/` scripts are Node 24 TypeScript run with plain `node`, so they work in both.
  Bash exists only in `infra/scripts/` and runs on Linux hosts.
- Docker runs in WSL2 with the memory cap of design 01 §5.2.1. Run one emulator at a time; the borrowed Android
  phone is the second device. The phone, GoTrue and Keycloak must share one issuer host (`sslip.io`, 01 §5.2.3).
- iOS is tested only on cloud simulators (the Codemagic lane, `ios-lane` label). Never claim iOS behaviour that no
  lane video shows.

## Commits and pull requests
- Conventional Commits in English: `type(scope): subject`, footer `Step: <id>`. The first commit of a step is
  `test(...)` with the failing tests.
- One PR per step, from the short template, opened last and not as a draft. The PR title is a valid Conventional
  Commit (it becomes the squash commit). The evidence is in the step record, never pasted in the PR body.
- Records (design 09 §2.4): `evidence/steps/<step id, lower case>/record.md` is the record of the step's own PR.
  Another PR that carries the same `Step:` id uses `evidence/steps/<step id, lower case>/<short-slug>.md`; the
  grouped dependency pass uses `evidence/deps/<gate, lower case>.md`. A merged step's record is never rewritten: a
  later correction is appended as a dated line (S0-163).
- Security-critical PRs (auth, migrations, policies, Edge Functions, wallet, pricing, live location, console, host
  scripts, workflows that hold secrets) carry the `security-critical` label, set by a `.github/labeler.yml` path or
  by hand, and need the second review round and `/security-review` with an independent reviewer's cross-check of
  every finding, recorded in the step record (S0-146, S0-162, S0-163). Never remove that label.
- Dependabot opens no PR for a routine version update. Its security updates still open theirs; in practice they
  exist for the npm lockfiles only (GitHub raises none for a container image or for an Action pinned by SHA). A
  security-update PR is the one exception to "nothing in the PR": nothing is pushed to the bot's branch, so its
  review record is a PR comment. Routine updates are taken in one grouped dependency pass per milestone (before each
  gate: G-F, G-C, G-Q, each G-X, G-FREEZE), in its own PR from `deps/<gate, lower case>`, with the 7-day release-age
  rule; `images.lock` and the action SHA pins are updated by hand in that pass. The monthly advisory review (ADR
  0005) stays; it also checks the container images of `infra/compose/images.lock` and the pinned Actions for
  security releases, and takes a security fix at once in a `deps/…` PR (S0-163).
- A planted-failure proof ("a planted X turns the check red") is a test in the step, or a local run whose output
  is pasted in the step record. Never open a PR only to show a check going red (S0-163).

## Stop and ask when
- the step card, the design and the code disagree;
- a test would have to change after it was written;
- a step will clearly exceed about 600 changed lines (ask whether to split; a split follows only a natural seam
  where each part is useful and green on its own);
- anything needs an account, a payment, a secret, an e-mail or an outside person;
- a P0 bug appears (stop the line and fix it first, with a regression test);
- the nightly on `main` is red (the next PR is its fix or revert).

## Logging
- One line per session in `docs/AI-USAGE.md`: date, step, what you did.
- Decisions go in `docs/decisions-log.md` or an ADR, never silently.
````

---

## 9. Docs as code

### 9.1 Deliverables map

| The brief asks for | Our deliverable | Source | Output |
|---|---|---|---|
| *le code source complet* | the repository with its full history | the repo | a GitHub invitation + a zip and a `git bundle`, as links (Exchange Online caps messages at 35 MB [V, research 07 A.2 #8]) |
| *la documentation technique* | **Technical documentation (TD)** | `docs/td/` | `CoUSJ-Technical-Documentation-v<version>.pdf` |
| *un guide d'installation et de déploiement* | **Installation guide (IG)** for a developer or evaluator, and **Deployment guide (DG)** for STI: two documents, because the readers differ | `docs/ig/`, `docs/dg/` | two PDFs |
| *un guide utilisateur* | **User guide (UG)** | `docs/ug/` | PDF (the FAQ also appears in the app) |
| *une présentation et une démonstration* | the deck, the demo script, the backup video, the SEC and DEP clips, the jury access kit | `docs/presentation/` | PDF (+ PPTX), video links |
| *description des mesures de sécurité mises en œuvre* | **Security & Privacy Dossier (SD)**, outline owned by 08 §24, with the reports pack | `docs/sd/`, `security/reports/` | PDF + the evidence archive |
| *transfert de compétences* | the handover plan and a recorded walkthrough | `docs/handover/` | PDF + video link |
| *documentation technique et fonctionnelle complète permettant la reprise, le déploiement et l'exploitation* (addendum of 7 Oct 2026, rcm rows ADD-DOC-*; added Wed 7 Oct 2026) | **Documentation index / « Guide de lecture »**: the seven required topics and every brief deliverable mapped to a document and chapter, with a reading path per role (§9.2) | `docs/README.md` | `CoUSJ-Documentation-Index-Guide-de-lecture-v<version>.pdf` (French and English) |
| *… ainsi que l'ensemble des fonctionnalités de l'application* (ADD-DOC-FEAT) | **Functional specification (FS)**, « Spécification fonctionnelle »: one card per feature | `docs/fs/`, generated in part from `docs/features.yaml` | PDF |
| *… l'administration* (ADD-DOC-ADMIN) | **Administration & moderation guide (AG)**, « Guide d'administration et de modération »: UG chapters 07–08 moved here, plus a system-administration chapter | `docs/ag/` | PDF |
| *… la configuration, la maintenance, les procédures de déploiement* (ADD-DOC-CONF, ADD-DOC-MAINT, ADD-DOC-DEPLOY) | the **DG**, extended with chapters 06a–06c, 14 and 15 (PDF title « Deployment and operations guide / Guide de déploiement et d'exploitation »), and the generated **configuration reference (CR)** as the annex of the TD, IG and DG | `docs/dg/`, `docs/runbooks/`, `docs/generated/config-reference.md` | PDF (the CR inside each) |
| *… la reprise* by STI's developers (ADD-DOC) | `CONTRIBUTING.md`: the workflow for human developers, with no AI tool needed, in the handover pack | the repository root, `docs/handover/` | the file + the handover PDF |

### 9.2 Structure of each deliverable

**Documentation index / « Guide de lecture » (`docs/README.md`; added Wed 7 Oct 2026, ADD-DOC)**: bilingual, French first, two to three pages; the first document a reader opens and the cover of the submission. It holds: (1) the topic map below, in the addendum's own words; (2) the brief's deliverables mapped the same way (§9.1); (3) a reading path per role; (4) the version, date and commit SHA of every PDF; (5) a note that `docs/design/` is a design-time record (Handover, below). Skeleton at B01, draft at B52, final at B114. `rcm-check` fails if an `ADD-DOC-*` row of `docs/rcm.yaml` has no evidence path.

| Topic (addendum) | rcm row | Where it is covered |
|---|---|---|
| *Architecture* | ADD-DOC-ARCH | TD 02 (and 03, 14); DG 01; SD 1 |
| *Installation* | ADD-DOC-INST | IG 01–10; DG 02 (server preparation) |
| *Configuration* | ADD-DOC-CONF | TD 03; the configuration reference (CR); DG 03, 05; AG 07 |
| *Administration* | ADD-DOC-ADMIN | AG (every chapter; AG 09 is system administration); DG 05 (who may sign in) |
| *Maintenance* | ADD-DOC-MAINT | DG 09–11 and 15 (the maintenance calendar and the runbooks); TD 16 |
| *Procédures de déploiement* | ADD-DOC-DEPLOY | DG 06a, 06b, 06c; DG 07, 08, 12, 14; `docs/runbooks/release.md` |
| *L'ensemble des fonctionnalités* | ADD-DOC-FEAT | FS (one card per feature); UG (members); AG (staff) |

Reading paths: **the jury** (about 30 min): this index → the « Synthèse » of the TD, FS and SD → the deck → the backup video. **STI's developers** (*reprise*): TD 01, 02 and 16 → `CONTRIBUTING.md` → IG → FS → CR. **STI operations** (*exploitation*): DG 01–15 → CR → the runbook index. **STI security, the RSSI and the DPO**: SD (its « Synthèse », chapters 0, 6 and 7) → DG 14 → TD 07. **USJ's moderators and administrators**: the AG. **Members**: the French quick-start → UG → the in-app FAQ (M67).

**Technical documentation (`docs/td/`)**

| # | Chapter | Main sources |
|---|---|---|
| 01 | Overview: purpose, v1 scope, users, the core loop, what was built and what was not | APP-CONCEPT §1, §3 |
| 02 | Architecture: component diagram, communication matrix, trust boundaries, sequence diagrams of the core loop (Mermaid) | 01 §2–§4, 08 §3 |
| 03 | Environments and configuration | 01 §5–§7 |
| 04 | Data model: the PostgreSQL requirements (PostgreSQL 17 as the only DBMS, the extensions and their licences, roles and schemas, settings, the STI-managed option; amended Wed 7 Oct 2026, ADD-TECH), the generated ERD and table catalogue, enums, retention | 01 §3.2, 02, generated |
| 05 | Domain logic: state machines, jobs, time rules, idempotency, error model | 03 |
| 06 | API: the generated RPC catalogue; Edge Functions | 03, generated |
| 07 | Identity and access | 08 §5–§6, 01 §8 |
| 08 | Realtime and notifications: channels, the outbox, the generated notification catalogue, reminders | 01 §10, §12; 03 §3.20 |
| 09 | Matching, maps, routing, ETAs, Navigate | 04 |
| 10 | The mobile app and the console: structure, screens, offline behaviour, performance budget | 05, 06 |
| 11 | The extras: one sub-chapter per shipped extra; an extra not shipped says "designed, behind a flag, not enabled" and why | the extras' designs |
| 12 | Settings and administration (the generated settings reference) | 03 §1.6, 06 §11 |
| 13 | Quality and testing: this section's strategy in short, then the results (test counts, coverage, compatibility results, E2E pass rates, the load test) | §4, CI artifacts, B101 |
| 14 | Scalability, operations, observability, backups | 01 §13–§15 |
| 15 | Dependencies, licences and costs: the component licence and openness register (every component and external service, with its exit path), the generated licence report with the licence exceptions, and the cost table, each paid or proprietary item justified (amended Wed 7 Oct 2026, ADD-TECH; the PostgreSQL requirements are in chapter 04, as 01 §3.2 says) | 01 §3.1, §17, generated |
| 16 | Maintainability: how to open, close or add a campus (configuration only: a `campuses` row, its gate `places` and its holidays; no code, index S0-30), a setting, a notification, a screen, a migration; conventions; the "first week for STI" list | §2, §6 |
| 17 | Known limitations and roadmap | APP-CONCEPT §5 later versions and §6 constraints, `docs/sd/known-issues.md` |
| App. | RCM (with the addendum rows ADD-*), ADR index, the FR/EN glossary (« Glossaire », also linked from the docs index), the configuration reference (CR) | generated; the glossary is hand-written (amended Wed 7 Oct 2026, ADD-DOC) |

**Installation guide (`docs/ig/`)**: 01 prerequisites (the exact versions of 01 §5.2.1; Docker Engine in WSL2 as the default for USJ machines: Docker Desktop is free for education, personal use and small businesses but needs a paid subscription for professional use in larger organisations and government entities [V, https://docs.docker.com/subscription/desktop-license/, read Wed 7 Oct 2026], so STI confirms its own licence position before using it; notes for plain Linux (Ubuntu LTS) and macOS (amended Wed 7 Oct 2026, ADD-DOC-INST; was [I, PLAN F7])); 02 get the code; 03 configure (each `.env` from its `.env.example`; the generated configuration reference); 04 start the backend (`pnpm dev:up`, `pnpm dev:doctor`); 05 load the demo data; 06 run the app (emulator, physical Android through `adb reverse`, the staging APK); 07 run the console; 08 run every test layer; 09 troubleshooting (WSL memory, ports, the single issuer host, line endings, the router DNS-rebinding fallback of 01 §5.2.3); 10 clean up. Proven by the stranger test (B107), and run once on a plain Ubuntu machine: a fresh WSL Ubuntu distro, inside B107 (added Wed 7 Oct 2026, ADD-DOC-INST; amended the same day: it also offered "the B108 VM before it is deleted", but B107 runs before the B108 VM exists).

**Deployment guide (`docs/dg/`)**: 01 target architecture and sizing (01 §3.2, §5.5, §15); 02 server preparation (Ubuntu LTS, Docker Engine, the provider firewall, SSH hardening, `host-audit.sh`); 03 secrets and configuration (`gen-secrets.sh` and the upstream key scripts, the generated configuration reference, 01 §6); 04 TLS (ACME, or STI's certificates); 05 identity: registering CoUSJ in USJ's Entra tenant step by step with the numbered STI registration checklist of 01 §8.4.1 (amended Wed 7 Oct 2026, ADD-AUTH: consent, assignment, optional claims, the `mail` attribute, the console's sign-out redirect, the go-live acceptance run; the production client ID never changes, only its secret rotates; runbook stub RB-AUTH-RELINK) and switching from Keycloak with no code change (01 §8.4–§8.5; the client secret of 6–12 months and its rotation, research 07 A.2 #4); 06 deployment procedures, in three parts (amended Wed 7 Oct 2026, ADD-DOC-DEPLOY; chapter 06 was a single 'deploying the backend' chapter): **06a first deployment** (`deploy.sh` on an empty host: preflight, migrations, functions, cron jobs, the first admin of AG 09); **06b routine release** (the release checklist `docs/runbooks/release.md`, §7.4: the pre-deploy dump, expand-then-contract migrations, functions, the console, `app.min_version` and `app.maintenance`, §6.2, §6.4); **06c rollback** (a forward fix by a new migration, or a restore of the pre-deploy dump; app compatibility through `app.min_version`, §6.2); 07 the console and the static pages; 08 mobile builds and store publication under USJ's accounts (identifiers, App Store privacy labels, Google Play Data safety, the account-deletion web page, 08 §21; builds without EAS or Codemagic: Android with `npx expo prebuild -p android` and `./gradlew bundleRelease`, signed with USJ's upload key, iOS with an Xcode archive on a USJ Mac under USJ's Apple team, 01 §16; the documented switch from Expo's push relay to direct FCM/APNs, 01 §10.1; amended Wed 7 Oct 2026, ADD-TECH); 09 backups and restore (01 §13 with the tested drill); 10 monitoring and alerting (01 §14, the watchdog); 11 upgrades, patching and key rotation (RB-03, RB-PATCH, RB-UPGRADE-STACK, RB-UPGRADE-APP, RB-CERT; amended Wed 7 Oct 2026, ADD-DOC-MAINT); 12 the go-live checklist (STI's security validation, the legal opinions, the wallet partner's gates, the fuel-price source permission); 13 incident response (RB-IR; the rollback itself is in 06c); **14 behind USJ's WAF and reverse proxy** (the STI integration sheet, `docs/dg/waf-integration.md`; added Wed 7 Oct 2026, ADD-SEC, ADD-DOC-DEPLOY; below); **15 operations and maintenance**: the maintenance calendar and the full runbook set (added Wed 7 Oct 2026, ADD-DOC-MAINT; below); annex: the configuration reference (CR, generated) and the runbook index. The PDF title becomes « Deployment and operations guide / Guide de déploiement et d'exploitation ». Proven by the DG rehearsal on a fresh VM (B108).

**DG chapter 14, « Behind USJ's WAF and reverse proxy » (`docs/dg/waf-integration.md`; added Wed 7 Oct 2026, ADD-SEC):** the STI integration sheet of 01 §7.4, in the order STI needs; 08 §16.6 owns the security rules. 14.1 what sits in front of CoUSJ: STI's WAF or ADC, TLS ending there on STI's HARICA certificate (the full chain, cross-certificate included, tested on the oldest Android), re-encrypted to Caddy or sent over an isolated network, Caddy on STI's certificates without ACME and with HTTP/3 off; 14.2 the sheet: hostnames and paths; methods `GET`, `HEAD`, `POST`, `OPTIONS`; content types (JSON; the photo as `multipart/form-data` with a filename; the Sentry envelope on `errors.*`; `.pmtiles` and `.pbf` with HTTP `Range`); body, header and URL limits; WebSocket rules (the pinned protocol version and its frame types, idle timeout ≥ 60 s, the 25 s heartbeat, no caching); the scoped exclusions (CRS 931130 on the console's `redirect_to`); the exemptions (the wallet partner's webhooks by HMAC and address allow-list, the uptime probe, k6); no bot defence, JavaScript challenge or CAPTCHA on `api.*`; the JSON 403 block page with a support ID; 14.3 the client-IP chain (`TRUSTED_PROXY_CIDRS`; how Caddy, GoTrue and Envoy read it); 14.4 the health URL `/healthz`; 14.5 WAF logs (masking, retention, who reads them); 14.6 the evidence: the Coraza + OWASP CRS lane, its exclusions and its claim; 14.7 what to re-check after a WAF policy change (the integration suite through the WAF); the traffic profile. Drafted in B50a, part of the DG draft at B52, measured values at B99, final at B108; its one-page summary is the SD's Annex I (08 §24).

**DG chapter 15, operations and maintenance (added Wed 7 Oct 2026, ADD-DOC-MAINT).** The runbooks live in `docs/runbooks/`, one file each, in §3.6's format (purpose, trigger, steps, verification, rollback); the DG annex and SD Annex G index them. Existing ones: RB-03 (rotation, 08 §17.2), RB-IR (incident, 08 §19.5), RB-MFA-RESET (06 §4.5), restore (01 §13.2), deletion requests (08 §20) and `release.md` (§7.4). Added:

| Runbook | Purpose and trigger | Main sources | At B100 |
|---|---|---|---|
| RB-OSRM-REFRESH | The monthly blue/green OSRM rebuild from a new Geofabrik extract, with the golden checks; a failed check keeps the old graph | 01 §9.1; 04 §3.9 | walked on staging |
| RB-TILES-REFRESH | The quarterly `lebanon-<date>.pmtiles` rebuild and swap, and the style's URLs | 01 §9.3; 07 §6 | desk check |
| RB-PATCH | Monthly OS updates, the image digest refresh in `images.lock`, the Trivy scan, a planned reboot | 01 §5.4.3, §5.5; 08 §18 | desk check |
| RB-UPGRADE-STACK | Bumping the vendored Supabase compose and the image digests; a PostgreSQL major upgrade (dump and restore into the new major, then the smoke test and the restore drill) | §2.2; 01 §5.4.4, §13 | walked on staging (a compose bump) |
| RB-UPGRADE-APP | The yearly Expo SDK bump, the Android target API and the iOS minimum, store resubmission, `app.min_version` | 05 §1, §18; §6.4 | desk check |
| RB-CERT | Certificates and expiring credentials: TLS (ACME, or STI's certificate with its full chain) and the Entra client secret's expiry (its rotation is RB-03) | 01 §5.1, §7.2, §8.4; 08 §17.2 | desk check |
| RB-CALENDAR | The yearly holiday calendar, and opening or closing a campus, in the console | 06 §9.7–§9.8; 02 DQ-7 | desk check |
| RB-JOBS | A failed or stale pg_cron or retention job (`job_runs`, the `ops-health` check `cron_stale`): diagnose, re-run, verify | 03 §6; 01 §14.5; 08 §20.7 | desk check |
| RB-DISK | Disk, log and GlitchTip housekeeping: image prune, log retention, backup space | 01 §13, §14.1, §14.3 | desk check |
| RB-SCALE-OUT | The scale-out path (documented, not built) for when load grows | 01 §15.3 | desk check |
| RB-AUTH-RELINK (stub) | "Never change the production client ID"; if STI must, a planned re-link by `tid` + `oid` after a spike | 08 §5.6; 01 §8.4.1 | stub only |

| When | What | Runbook |
|---|---|---|
| Daily | Read the watchdog and GlitchTip alerts; check `backup_ok` | 01 §14.4–§14.6 |
| Weekly | `restic check`; the Trivy results; disk use | restore, RB-PATCH, RB-DISK |
| Monthly | Restore drill [I]; OSRM refresh; OS patching; audit-log review (AG 09) | restore, RB-OSRM-REFRESH, RB-PATCH |
| Quarterly | Tiles refresh; review of dependency and stack upgrades | RB-TILES-REFRESH, RB-UPGRADE-STACK |
| Yearly, before the academic year | The holiday calendar and the campus list; the Expo SDK and the store minimums | RB-CALENDAR, RB-UPGRADE-APP |
| At expiry | The Entra client secret (6–12 months); certificates ACME does not renew | RB-CERT, RB-03 |
| On an event | An incident, a lost authenticator, a deletion request, a failed job, load growth, a client ID change | RB-IR, RB-MFA-RESET, deletion requests, RB-JOBS, RB-SCALE-OUT, RB-AUTH-RELINK |

The calendar is repeated in `first-week-for-sti.md`.

**User guide (`docs/ug/`)**: 01 getting started (sign-in, first run with 18+ and the charter, the driver attestation); 02 as a passenger (pickup pin, search, request, My trips, cancel); 03 as a driver (publish, repeating trips, the time promise, requests and invites, stops and detours, edits and cancellations, Navigate); 04 on the trip day (the map, chat quick replies, arrival, « Absent », "driver didn't come", contests); 05 safety and privacy (block, report, location consent, the privacy centre, export, delete; Emergency from X5); 06 one section per shipped extra; 07–08 moved to the AG (amended Wed 7 Oct 2026, ADD-DOC-ADMIN; the two numbers stay reserved); 09 FAQ. The UG's « Synthèse » is the French member quick-start (1–2 pages), also built on its own as `CoUSJ-Demarrage-rapide-v<version>.pdf`. Screenshots come from the Maestro flows (§9.3).

**Functional specification (`docs/fs/`, « Spécification fonctionnelle »; added Wed 7 Oct 2026, ADD-DOC-FEAT)**: the as-built description of every feature, for STI's functional owner, the jury and the people who manage the moderators. One card per feature `FS-nn` (amended Wed 7 Oct 2026: was `F-nn`, which clashed with the brief's row ids F-00 … F-12 of research 01 §1 used in `docs/rcm.yaml`), listed in `docs/features.yaml` (id, title, actors, steps, screens, settings keys, notification types, Maestro and Playwright flow ids, `rcm.yaml` rows, status). `tools/docs/features.ts` generates each card's skeleton and reference parts; the flows, rules and errors are written by hand in the feature's own PR (§3.6). Each card has: actors and roles; preconditions; the main and alternative flows; business rules with their `app_settings` keys and defaults; states (a Mermaid diagram from 03 §3); notifications; screens (M-ids) and console pages (C-ids); permissions; data collected (from `data-inventory.yaml`); errors and rate limits; the brief or addendum row; the test flow ids; the status (shipped, or "designed, behind a flag, not enabled").

| Cards | Features | Steps |
|---|---|---|
| FS-01 … FS-17 (members, core) | FS-01 sign-in and eligibility · FS-02 first run: 18+, charter, driver attestation · FS-03 profile, person card and the Verified mark · FS-04 publish a one-day trip · FS-05 repeating trips · FS-06 "Where to?" search and ranked results · FS-07 trip detail and the request · FS-08 passenger pins and invites · FS-09 accept, decline, stops and warnings · FS-10 notifications: inbox, push and reminders · FS-11 one-to-one chat · FS-12 My trips, edits and cancellations · FS-13 weekly bookings · FS-14 trip day: Navigate, live location, the pickup range, arrival detection and late-arrival marks, no-shows and contests (live parts since S0-58) · FS-15 report and block · FS-16 privacy centre: consents, export, deletion · FS-17 help, about and the FAQ | B07–B09, B13, B24–B39, B43, AT-1 |
| FS-18 … FS-25 (console, core) | FS-18 console sign-in and MFA · FS-19 audit log · FS-20 reports and moderation · FS-21 users, staff and roles · FS-22 contests · FS-23 campuses, places and calendar · FS-24 rules, app settings and feature flags · FS-25 overview | B19, B20, B40–B42, B44–B46 |
| FS-26 … FS-32 (extras) | FS-26 X1 profile photo and car details · FS-27 X2 traffic-aware ETAs (the traffic provider; live location and arrival moved to FS-14, S0-58) · FS-28 X3 fair pricing and Impact USJ · FS-29 X4 ratings and reliability counts · FS-30 X5 Emergency · FS-31 X6 wallet in TEST MODE · FS-32 X7 comforts (one section per comfort) | B56–B97 |

The brief's six functions map to FS-01 (F1); FS-04, FS-05, FS-12 (F2); FS-06, FS-07 (F3); FS-07 to FS-09 and FS-13 (F4); FS-11 (F5); FS-10 (F6). Core cards consolidated at B51, the rest at B105.

**Administration & moderation guide (`docs/ag/`, « Guide d'administration et de modération »; added Wed 7 Oct 2026, ADD-DOC-ADMIN)**: for USJ's moderators and administrators, and for STI; it takes over UG chapters 07–08. 01 who runs CoUSJ: the staff roles (06 §1.1, §5.1); 02 console sign-in and MFA (06 §4, C01); 03 reports and moderation (06 §9.3); 04 contests (06 §9.4); 05 users (06 §9.5); 06 campuses, places and the calendar (06 §9.7–§9.8); 07 rules, app settings and feature flags (06 §9.9–§9.10, the generated settings reference); 08 the extras' pages as shipped (06 §9.12–§9.17); **09 system administration**: (a) the first admin and break-glass (06 §5.7, `bootstrap-admin.sh --tid --oid`); (b) granting and revoking staff roles, the last-admin guard (06 §9.6); (c) a lost authenticator (RB-MFA-RESET); (d) settings and flags: who changes what, and how (the CR); (e) reviewing the audit log, monthly and after an incident (06 §9.11); (f) privacy requests made on a member's behalf (the deletion-requests runbook, 08 §20); (g) moderation service levels (index OQ-EB-21's defaults until STI names the moderators); (h) who may sign in: users, groups and app roles on the CoUSJ application in USJ's tenant (STI; DG 05, 01 §8.4.1); 10 staff FAQ. Screenshots come from the console Playwright specs (§9.3). Drafted at B52, completed at B109.

**Configuration reference (CR, `docs/generated/config-reference.md`; added Wed 7 Oct 2026, ADD-DOC-CONF)**: one generated table of every setting that changes CoUSJ's behaviour, grouped by 01 §6.1's classes C1–C4, plus the GUCs set by `deploy.sh`, the compose profiles (01 §5.4.4), the Caddyfile template variables (01 §7.2), the EAS build profiles and identifiers (§6.3, 05 §18) and the `features.*` flag defaults by phase (03 §1.6). Each entry gives who changes it, how (rebuild, redeploy, or the console), whether it is secret, its default and its rotation runbook. Built by `tools/docs/config.ts` (§9.3); the annex of the TD, the IG and the DG.

**Security & Privacy Dossier (`docs/sd/`)**: the chapters 0–17 and annexes A–J of 08 §24 (I, the WAF integration summary, and J, the security test plan, added Wed 7 Oct 2026, ADD-SEC), in English, with its 1–2 page French « Synthèse » at the front (amended Wed 7 Oct 2026, ADD-DOC: previously only if USJ asked; 08 §24, §9.4). This section only says where it lives, which parts are generated (§9.3) and when each chapter is written (the step sequence: core chapters at B51, extras' chapters at their mini-gates, the rest at B106).

**Presentation and demonstration (`docs/presentation/`)**: `demo-script.md` (the acceptance spec: scene → brief rows → Maestro flow → fallback; drafted in B00, kept current; since the campus update of 2 Oct 2026 every scene names its campus, the core path runs on CST, one short scene repeats "Where to?" for a Beirut campus (CSH by default) to show that a campus is a choice, not a fork, and the seed lets any active campus a juror names be shown on request; screenshots and personas show students only, S0-18; the person rows and the person card show "✓ Verified" for Karim Haddad, Maya Khoury and Léa Azar, who each have a completed trip (Léa keeps it after her later confirmed no-show: the mark is a milestone, kept for good), and nothing for a new member such as Jad Tannous or for a generated driver with no completed drive, S0-35, S0-38, 02 §14.3); `deck/` (the slide source; default Marp Markdown exported to PDF and PPTX, Open questions OQ-5); `qa-bank.md` (at least 20 prepared answers); `video/` (script and captions; the video file itself is in the archive); `rehearsal-log.md`; `jury-access-kit.md` (the fictitious persona sheet with demo-only credentials, the APK link and install steps, the console URL, the labelled iOS simulator videos).

**Handover (`docs/handover/`)**: `handover-plan.md` (4–6 weeks after the results: sessions, contacts, response time, the brief's *transfert de compétences*); `accounts-inventory.md` (every account: owner, purpose, transfer path, no secrets, 08 §17); `first-week-for-sti.md`; the walkthrough video link.

**`CONTRIBUTING.md` and the `docs/design/` banner (added Wed 7 Oct 2026, ADD-DOC; the handover pack links both)**: `CONTRIBUTING.md` lets a human developer at STI work on CoUSJ without any AI tool. It explains: how to install (a link to the IG); how a change is made (a `step/*`, `fix/*` or `docs/*` branch, §2.9; tests first, §4.2; the Definition of Done, §3.2, as a checklist; the PR template, §2.10); what the hooks and CI gates check, and how to fix a red one (§2.7, §5.2, §9.4); the commit rules (§2.8); how to regenerate the docs (`pnpm docs:gen`, `docs:pdf`) and the types (`db:types`); how to add a migration, a setting, a screen or a campus (TD 16); and where to report a security issue (`SECURITY.md`). It says once that `CLAUDE.md` and `.claude/` served the AI-assisted workflow used to build v1, and that nothing else depends on them. `docs/design/README.md` is a banner: « These files are the design-time record (Sep–Oct 2026), with their change logs, critic passes and the student's answers. The as-built truth is the TD, the FS, the DG and the generated references in `docs/generated/`. Where they differ, the as-built documents win. » The docs index says the same.

### 9.3 Generated content

Generated files start with `<!-- GENERATED by tools/docs/<script>.ts: do not edit -->`, live in `docs/generated/` (screenshots in `docs/ug/img/` and, since Wed 7 Oct 2026, `docs/ag/img/`), and are regenerated by `pnpm docs:gen`. CI regenerates them and fails on any difference.

| Output | From | Script |
|---|---|---|
| ERD (Mermaid `erDiagram`) | the local database's `information_schema` | `tools/docs/erd.ts` |
| Table catalogue | `information_schema` + `COMMENT ON TABLE/COLUMN` + `docs/data-inventory.yaml` | `tools/docs/tables.ts` |
| RPC catalogue | `pg_proc` + `COMMENT ON FUNCTION` + the error-code table | `tools/docs/rpc.ts` |
| RLS and RPC matrices (SD ch. 5) | `security/rls-matrix.yaml`, `security/rpc-matrix.yaml`, the latest `db` run's results | `security/rls-gen.ts --docs` |
| Data inventory (SD ch. 6) | `docs/data-inventory.yaml` | `tools/docs/inventory.ts` |
| Settings reference | the `app_settings` default rows and the 06 §11 registry | `tools/docs/settings.ts` |
| Configuration reference (CR: the annex of the TD, IG and DG) | the comments in every `.env.example`, the `app_settings` defaults and public keys, the GUCs in `deploy.sh`, the compose profiles, the Caddyfile template variables, the EAS build profiles, the `features.*` defaults by phase | `tools/docs/config.ts` (replaces `env.ts`; amended Wed 7 Oct 2026, ADD-DOC-CONF) |
| Licences and dependencies | `pnpm licenses list --json` + `infra/compose/images.lock` + `security/licence-exceptions.yaml` (amended Wed 7 Oct 2026, ADD-TECH; 01 §3.1 is the hand-kept register beside it) | `tools/docs/licences.ts` |
| Notification catalogue | the `packages/i18n` notification templates + 03 §3.20's event list | `tools/docs/notifications.ts` |
| RCM (TD appendix, deck) | `docs/rcm.yaml` | `tools/docs/rcm.ts` |
| Brief traceability (SD ch. 0) | 08 §2's matrix with evidence paths | `tools/docs/brief-trace.ts` |
| UG screenshots | `takeScreenshot` steps in the Maestro flows (English, demo data, student personas only: index S0-18) from the latest green nightly | `tools/docs/screenshots.ts` |
| AG screenshots (added Wed 7 Oct 2026, ADD-DOC-ADMIN) | `page.screenshot` steps in the console Playwright specs (06 §13.3; English, demo data, fictitious staff personas) from the latest green nightly, written to `docs/ag/img/` | `tools/docs/screenshots.ts` |
| FS cards (added Wed 7 Oct 2026, ADD-DOC-FEAT) | `docs/features.yaml` + the settings, notification, RPC and screen catalogues + the RLS and RPC matrices + `docs/data-inventory.yaml`; the hand-written parts kept between markers | `tools/docs/features.ts` |
| Security results (SD ch. 16) | `security/reports/<latest>/` | `tools/docs/security-summary.ts` |

**Notes as built (Wed 23 Dec 2026, B46):** the AG screenshots are not taken from a nightly by `tools/docs/screenshots.ts`. `pnpm docs:screenshots` takes them on a local stack (`apps/console/e2e-shots`): it drops the local database, loads the demo data, signs in as the seeded staff and writes `docs/ag/img/`. It needs `pnpm dev:up` first; `docs:gen` and CI do not run it, so the pictures do not fail a drift check.

### 9.4 How the docs stay current

- **Blocking gates** (in `static`, except the inventory check in `db`): docs-touch (a PR that changes `apps/`, `packages/`, `supabase/` or `infra/` must also change `docs/` or `CHANGELOG.md`, or carry `docs:n/a` with a reason); rcm-check (every row has a status; every `done` row's evidence paths exist); `env:check`; the inventory check; generated-docs drift; i18n completeness; scene coverage; **fs-coverage** (every `docs/features.yaml` entry has its FS card, every shipped M-id and C-id is named by a card, and every card names its `rcm.yaml` row; added Wed 7 Oct 2026, ADD-DOC-FEAT).
- **Stubs:** an unwritten part is marked `TODO(docs): <what>`. The weekly `docs-pdf` job counts them. G-Q (B55) allows none in the core chapters; the code freeze (B110) allows none anywhere.
- **PDF build:** `pnpm docs:pdf` runs pandoc in a pinned container with one template (cover with the English title and a French subtitle, version, date and commit SHA; table of contents; page numbers); Mermaid diagrams are pre-rendered to SVG by mermaid-cli in a pinned container. Weekly in CI and at every release.
  *As built (Sat 26 Dec 2026, B105):* the diagrams are drawn as PDF, not SVG: LaTeX takes a PDF drawing as it
  is, and Mermaid's SVG labels are HTML that an SVG converter does not draw.
- **Language:** English (APP-CONCEPT §1). Quotes from the brief stay in French, in italics, with an English gloss. If AT-4 fires (USJ requires French), full French editions of the UG and the AG are added in Phase 5 (amended Wed 7 Oct 2026: the French parts in the next bullet no longer wait for AT-4).
- **French, without waiting for AT-4 (added Wed 7 Oct 2026, ADD-DOC; e-mail 2, question 4, asks USJ whether this is enough, and this bullet is its default):** English stays the full text. French is added where readers start: the docs index (bilingual); a 1–2 page « Synthèse » after the cover of every PDF (TD, FS, IG, DG, UG, AG, SD, the handover plan), written in a `synthese.fr.md` in each document's folder, which the PDF template places after the title page; the French member quick-start (the UG's « Synthèse »); and the FR/EN glossary in the TD appendix. Each « Synthèse » is written when its document is finished (B105–B109) and checked against it at sign-off. If e-mail 2 shows that STI has a template, the PDF template follows it. This bullet supersedes PLAN v4's 'UG in French + an EN summary' (PLAN W15's "Outputs" line, "UG final (FR + an EN summary)", and the L-08 user-guide row of PLAN §6 "Coverage check"; amended Wed 7 Oct 2026: the line numbers 799 and 1194 had moved).
- **Sign-off:** each deliverable's front matter carries `Reviewed by <student> on <date> for v<version>`, filled in at B105–B109.

### 9.5 Supporting records

| File | What it holds |
|---|---|
| `docs/rcm.yaml` | the requirements coverage matrix: every brief row ID (research 01 §1) and every addendum row (ADD-AUTH, ADD-TECH, ADD-SEC, ADD-SEC-*, ADD-DOC, ADD-DOC-*; added Wed 7 Oct 2026, `BUILD-STEPS.md` §10.2), its status, the step that delivers it and its evidence paths |
| `docs/data-inventory.yaml` | every column: purpose, legal basis, visibility, retention, deletion behaviour (02 DM-13, 08 §20.4) |
| `docs/features.yaml` | the feature list behind the FS: one entry per `FS-nn` (added Wed 7 Oct 2026, ADD-DOC-FEAT) |
| `docs/design/README.md` | the banner: the design files are a design-time record; the as-built truth is the TD, FS, DG and the generated references (added Wed 7 Oct 2026, ADD-DOC) |
| `docs/steps.md` | the step list with status, PR and gate (§1.3) |
| `docs/adr/` | architecture decisions (ADR-0001 stack, 0002 environments, 0003 iOS lane …) |
| `docs/decisions-log.md` | smaller decisions, every TR-step outcome, every accepted item; 07's UD-READY signature |
| `docs/external/questions-status.md` | the 7 items of e-mail 1 and the 6 questions of e-mail 2 (`email-el-bitar-2.md`; index OQ-EB-*, e-mail 2 being OQ-EB-43 … OQ-EB-48): sent, answer, date, default applied (amended Wed 7 Oct 2026: this said "the 8 e-mail items") |
| `docs/gates/*.md` | gate records: the checklist, evidence links, the student's decision |
| `evidence/index.md` | every clip and artifact: step, date, commit, SHA-256, archive location |
| `evidence/steps/<step id, lower case>/record.md` (added Tue 10 Nov 2026, S0-163) | the step record: the red and green outputs, the pass log, the review record with every finding and its proof, and the ticked Definition of Done (§2.10); made from `evidence/steps/TEMPLATE.md`. §2.4 names the record of a pull request that is not the step's own: `evidence/steps/<step id, lower case>/<short-slug>.md`, and `evidence/deps/<gate, lower case>.md` for the grouped dependency pass |
| `docs/devices.md` | the device inventory (the borrowed phone's model, Android version, until when; emulator profiles) |
| `docs/AI-USAGE.md` | the AI-assistance disclosure, one line per session (and 07 §12.4's prompt log for generated illustrations; amended Fri 9 Oct 2026, S0-59: the app has no illustrations, so the log covers only material outside the app, such as the deck and the demo video) |
| `docs/dev-log/` | short daily notes |
| `docs/handover/accounts-inventory.md` | every account and its transfer path, without secrets |

Videos and other large files are not committed. They go to the evidence archive (default: a `CoUSJ-evidence/<step>/` folder in the student's USJ OneDrive, which shares easily inside USJ's tenant, Open questions OQ-4) and are listed in `evidence/index.md` with their SHA-256. CI artifacts are kept only for their retention period, so anything the jury may see is copied to the archive. *Amended Tue 10 Nov 2026 (S0-163):* a step's device or emulator clip is archived and listed in `evidence/index.md` in pass 4 of that step, as before. The iOS simulator video of a native-affecting step comes from the lane on the step's PR, after pass 4 is committed. It is linked in the PR comment that records the lane run, and its row (SHA-256 and archive place) is added to `evidence/index.md` in pass 4 of the next step, which names it in its step record (§3.2 H1).

---

## 10. The step sequence

### 10.1 How to read it

- Every step below is **one PR** (fix rounds excepted, §1.3), done only when its **Done when** checks hold **and** the Definition of Done (§3) is complete. Each card lists its goal, contents, dependency, checks, evidence, the other sections' steps it implements (**Refs**) and, where relevant, the external dependency and its default path.
- The order is strict: a step starts when the previous one is merged. "Depends on" names the step whose output is actually needed; it never allows skipping ahead. *Amended Mon 16 Nov 2026 (S0-166, the student's decision of Mon 16 Nov 2026): the order is flexible, based on the project and the scope decided, and steps run in parallel where they do not interfere (§1.1).*
- **Default evidence** for every step, unless its card adds more: the merged PR with its pasted red and green outputs, the CI run links, and, for UI steps, the demo clip listed in `evidence/index.md` (DoD H1). Short cards (design passes, console pages, comforts) state only what differs from the defaults; their goal is their title.
- "Security-critical" in a card's header means §3.4 applies (line-by-line session).
- **Amended Tue 10 Nov 2026 (S0-163):** every step is still one PR and is done only once that PR is merged. The PR is opened last, once passes 1 to 4 are done locally, and not as a draft (§3.1). The default evidence is now the step record (`evidence/steps/<step id, lower case>/record.md`, §2.10) with its pasted red and green outputs, the merged PR that names it, that PR's CI run and, for UI steps, the demo clip. Where a card asks for "the PR's outputs", read the step record. Where a card asks for a planted failure or a canary with "run links" or "both linked", the proof is a test in the step, or a local run whose output is pasted in the step record; no pull request is opened only to show a check going red (§4.2). Links to runs that happen anyway (the step's own `pr-checks` run, a lane, a `deploy-staging` run) stay as links on the PR (its checks and, for a lane, a PR comment), not in the step record or the PR body. "Security-critical" in a card's header makes the step security-critical whatever paths its diff touches (§3.4): it gets the second review round and `/security-review`, and Claude sets the label by hand when it opens the PR. The cards of steps already merged are left as written.
- Each extra (Phase 4) opens with a **design pass**: a re-check of the extra's F2 boards against the built core (every extra is already at F2 at UD-READY in B00, S0-26, 07 UI-12 and §12.6 item 4; the DR checks; a 3-person mini hallway test for X6 (X2's was dropped with its live parts, S0-58); X6 also re-checked against the payment partner's hosted flow once it is known), and closes with a **mini-gate**. Every extra except X2 ships behind its `features.*` flag (03 §1.6), OFF until its mini-gate passes (X2, the traffic provider alone since S0-58, ships behind the setting `traffic.provider`, `none` by default, and has no `features.*` flag); the core suite must stay green throughout, so the product stays submittable after every merge. One flag is core (S0-58): `features.live_location`, the privacy kill switch of the core live location, ON from B38a, the one stated exception to "Core never branches on flags" (05 §4.5).
- Security per step: the "security is checked" part of each step is its row in 08 §23 (DoD F3).
- **Live location in the core (added Thu 8 Oct 2026, index S0-58):** three lettered inserts after B38, B38a, B38b and B38c (like B50a), take the live work of B62, B63 and B65 into Phase 2, and B39 now depends on B38c; B45 takes the live switch, the late-arrival contests, the campus geofence, the arrival rule groups and the demo timing profile from B66; G-C (B48) takes the live gate items of B67; X2 keeps only the traffic provider (B61, B64, B66, B67), and B62, B63 and B65 stay as "moved" stubs so their ids still resolve. `BUILD-STEPS.md` carries the same cards.
- **The 7 Oct 2026 addendum (added Wed 7 Oct 2026; ADD-AUTH, ADD-TECH, ADD-SEC, ADD-DOC):** the work of the gap check's eight actions is folded into existing steps, plus one lettered insert, B50a (the WAF compatibility lane, §10.7). The steps concerned are B01, B02, B07, B08, B09, B12, B16, B19, every feature step (its FS card), B50a, B51, B52, B55, B58, B86, B99, B100 and B105–B114. `BUILD-STEPS.md` §10 lists each step's added scope and estimated hours, and its cards carry every addition in their "Added Wed 7 Oct 2026" lines, which bind like this section. The cards below repeat them only in part (B01, B07, B08, B16, B50a, B51's dependency, B52, B99, B100, B109 and B114), and the cards B02, B09, B12, B19, B55, B58, B86, B105–B108 and B113 show only their earlier scope here. So for every step concerned, read the card below together with its `BUILD-STEPS.md` card; where they differ on the added scope or the added done-when checks, the `BUILD-STEPS.md` line holds them (amended Wed 7 Oct 2026: this said the cards below include those additions). The reconciled list holds the detail; this section still owns the sequence.
- **Forward references (critic pass, 28 Sep 2026).** Postgres validates a `language sql` function body at creation (`check_function_bodies` is on by default [V, https://www.postgresql.org/docs/current/runtime-config-client.html]), and a plpgsql body that names a missing table fails at its first call. So a function, policy or job never names a table that a later step creates: it ships without that branch, and the step that creates the table re-creates the function (`create or replace`) with the new branch and its tests. The known cases, listed in `BUILD-STEPS.md` §0: `private.in_ride_context` (self in B09; pending requests B31; bookings B33; conversations B35), `search_trips` (E9 in B31, E10 in B33), `private.job_materialise_series` (the renewal call in B37), `private.user_has_overlap` (driven trips in B29, bookings in B33), `route_quotes.trip_id` (FK in B28; *(as built Sat 28 Nov 2026: B15's slice was built after B28's tables, so the FK came with the table; BUILD-STEPS §0)*), and `blocks` created early in B11. The `private.is_verified` case (02 §5.5, index S0-35: a stub returning `false` from B26, then `private.verified_state` and the full helper in B40) was withdrawn Fri 2 Oct 2026 by index S0-38: the Verified mark is the column `profiles.verified_at` (02 §5.5), which ships with its reader `private.is_verified` in B26 (02 §13.3; both name only `profiles`, so no stub), so B26 and B30 read it without naming a later table (`false` for everyone until B38), and B38's completion transitions (and B42's dispute resolution) set it once through `private.mark_verified`.

### 10.2 Anchors, gates and the stop rules

**Fixed external dates** (APP-CONCEPT §7; the only dates in this plan):

| Date | What | What it gates here |
|---|---|---|
| Mon 28 Sep 2026, 08:30 | The e-mail to M. El Bitar goes out (the student) | the answers that fire AT-1, AT-3 … AT-7 |
| Fri 16 Oct 2026 | Answers wanted; unanswered questions take our defaults | AT-1 (SSO), AT-3 (brand), AT-4 (English), AT-5 (stack), AT-6 (AI use), AT-7 (presentation) |
| Fri 30 Oct 2026 | The Apple answer | AT-2 (TestFlight), else the simulator path for good |
| Fri 18 Dec 2026 | Last day anything may depend on STI (USJ is closed 24 Dec – 3 Jan) | every STI action of AT-1 and the DG's Entra chapter; STI's security template for the dossier (08 OQ-S8) |
| Thu 14 Jan 2027 | Target submission (buffer Fri 15 Jan) | B114 |
| Mon 18 Jan 2027, 13:00 | Hard deadline | none after it |

**Gates:**

| Gate | Step | Pass rule |
|---|---|---|
| UD-READY | inside B00 | 07 §12.6, signed by the student |
| G-F foundations | B22 | the card's checks; tag `v0.1.0` |
| G-C core complete | B48 | the card's checks; tag `v0.2.0` |
| **G-Q core quality gate** | B55 | *"If we stopped here, could we submit and do well?"* answered **yes** by the student (APP-CONCEPT §5 Phase 3). No extra starts before it |
| G-X1 … G-X7 | B60, B67, B73, B77, B80, B88, B97 | the extra's checks, the core suite still green, its flag ON in staging (G-X2: `traffic.provider` set in staging as S-TRF-1 allows; X2 has no `features.*` flag since S0-58); tags `v0.4.0` … `v0.10.0` |
| G-FREEZE | B110 | `v1.0.0-rc.1`; only P0 fixes after it, each with a written reason |
| G-SUBMIT | B114 | the package sent; tag `v1.0.0` |

**Amended Tue 10 Nov 2026 (S0-163):** before each of G-F, G-C, G-Q, each G-X and G-FREEZE, one grouped dependency pass takes the routine version updates, in its own PR (§4.14). A gate is passed only once its grouped dependency pass has been merged. The pass's branch is `deps/<gate, lower case>` (for example `deps/g-f`), and its commits and PR carry the footer `Step: <the gate's step id>` (for example `Step: B22` for G-F; §2.4). Its record is `evidence/deps/<gate, lower case>.md` (for example `evidence/deps/g-f.md`), never the gate step's own folder. The first one, before G-F, also takes the updates of the routine Dependabot PRs open on Tue 10 Nov 2026 (#62, #63, #65; §1.2). #58, a security update, does not wait for it (§1.2).

**Stop rules:**
1. **P0 stops the line** (§3.5): the next PR fixes it.
2. **A red nightly on `main` stops new steps** until its fix or revert merges (§4.8).
3. **The remaining-work note (informational, not a rule; student answer, Mon 28 Sep 2026).** At each mini-gate, the gate record shows a short note: the extras still to build and the Phase 5 steps (B98–B114), set against the Thu 14 Jan 2027 submission at the pace actually observed so far. It informs the student's choice; it triggers nothing by itself.
4. **Phase 5 starts per content, not on a date** (the student's answer to OQ-6, Mon 28 Sep 2026; the earlier default "no later than Mon 7 Dec 2026" is withdrawn). Phase 5 starts when the content the student wants is done: at a mini-gate, the student records that no further extra will start. The extras not built are recorded as "not built in v1" (they keep their designs and go to the roadmap); an extra in progress that has not passed its mini-gate ships with its flag OFF and is listed as a known limitation; its merged code stays, tested and switched off. Phase 5 stays short because every step already updates its docs (the quality rule, §3). Hint: the usability test (B103) and the stranger test (B107) need outside people, which is easier before USJ closes on Thu 24 Dec 2026. The only fixed dates are APP-CONCEPT §7's.
5. **Nothing may depend on STI after Fri 18 Dec 2026.** Any STI item not done by then freezes on its default.

### 10.3 Answer-triggered steps (TR)

Each TR step is inserted at the **next step boundary** after its trigger fires (never in the middle of a step), unless the card says otherwise.

| Step | Trigger | Where it is inserted | Contents and done when | Default path if the answer is no or silent |
|---|---|---|---|---|
| **AT-1 Real Microsoft sign-in** · security-critical | Fri 16 Oct passes, or the STI answer to e-mail item 1 arrives. **Fired Wed 7 Oct 2026 (ADD-AUTH):** the addendum allows « une authentification locale ou un environnement Microsoft Entra gratuit » for design and pre-selection and offers no USJ test registration, so Branch B is the path now; Branch A only if e-mail 1 item 1 or e-mail 2, question 1, brings a USJ registration. **Time box:** the student's part (the Azure for Students sign-up with a personal Microsoft account, the default directory and ≈ 6 fictitious users with their `mail` filled in, 01 §8.3 steps 1, 2 and 4) is done during Step 0, by Fri 16 Oct 2026 by default (index OQ-ST-29); the app registration and the wiring keep their slot after B48. If the sign-up fails, 01 §8.3's "Options checked" gives the order of fallbacks; Keycloak alone is compliant for pre-selection (the addendum's « authentification locale »; `BUILD-STEPS.md` §2) | after B48 (01 ARCH-13 schedules the provider switch after the core), and before B55 so the core tape shows it. If STI grants a USJ dev registration, the registration request (redirect URI, claims, 01 §8.4) is drafted by Claude and sent by the student at once, so STI's part is done by Fri 18 Dec | Branch B (default): the student creates our own Entra test directory on Azure for Students with a personal Microsoft account; the app registration and ≈ 6 fictitious users (01 §8.3); GoTrue's Azure provider on staging; the test tenant added to `app.auth_allowed_tids`; the `auth.provider` switch (01 §8.5). Branch A: the same wiring against the USJ dev registration, if granted. **Done when:** an Entra test user and a Keycloak persona both sign in on staging with the same claim shape; the edge personas are still refused; a production-mode `compose-smoke` with Keycloak enabled fails preflight (01 §8.5); the deck wording says "our own Microsoft test directory with fictitious users" | Keycloak stays the demo login and the DG explains the switch; APP-CONCEPT §2 Sign-in |
| **AT-2 iPhone via TestFlight** | Written USJ confirmation of an Apple team the student can join (answer wanted by Fri 30 Oct) | the next boundary after the trigger, but not before B22 (it needs the lanes and push) | Accept the invitation; the App Store Connect record under a USJ-owned bundle id (never `lb.edu.usj.cousj` in a personal account); APNs key in EAS; an EAS iOS build of the `staging` profile to TestFlight; the student's iPhone signs in and receives a real push; VoiceOver pass on core screens; MobSF on the IPA. **Done when:** a TestFlight build on the iPhone signs in and gets a push (clip) | iOS evidence stays simulator-only, labelled honestly (research 09 §5); the deck says so (APP-CONCEPT §6) |
| **AT-3 Brand swap** | The official logo files and charte graphique arrive (e-mail item 4) | the next boundary | 07 §2.3's one-PR swap: `tokens.json` brand values, the brand font if the charte typeface is licensed for apps (it can replace only Inter ExtraBold in the brand moments; app text stays in the system fonts, S0-40; 05 Q6, 07 §2.3), logo assets (USJ's full logo becomes the splash, which is plain white until then, S0-57); `tokens:test` green; screenshots and UG images regenerated; the UD-READY record amended | 07 §2's fallback, accepted by the student at UD-READY |
| **AT-4 French required** | E-mail item 6, or question 4 of e-mail 2, says the app or documents must be in French (amended Wed 7 Oct 2026, ADD-DOC) | the catalogue part at the next boundary; the documents part inside Phase 5, before B105 | Add the `fr` catalogue (keys already exist), the French banned words, a French edition of the UG and of the AG (the French « Synthèses », the member quick-start and the FR/EN glossary no longer wait for AT-4: §9.4, amended Wed 7 Oct 2026, ADD-DOC); the pseudo-locale run already proved the layouts | English everywhere (APP-CONCEPT §1) |
| **AT-5 STI stack requirement** | E-mail item 5 names a required technology or hosting constraint | the next boundary | An ADR with the impact analysis (what changes, what stays, what it costs); the student decides; any resulting work becomes inserted steps | Continue with the stack of APP-CONCEPT §4; the TD documents the exit paths (Postgres-first, direct FCM/APNs) |
| **AT-6 AI assistance refused** | USJ says on its own that AI-assisted development is not allowed (the e-mail no longer asks: the question was removed on Mon 28 Sep) | immediately | Claude stops writing code that day; the student asks USJ what happens to existing work and decides | Allowed with disclosure (`docs/AI-USAGE.md` and a deck line) |
| **AT-7 Presentation format** | E-mail item 7's answer | before B112 | The deck, the demo script's timing and the rehearsals follow USJ's format | A 10-minute pitch, a 5-minute live demo, Q&A |

### 10.4 Step 0

#### B00 · Design complete (Step 0)
**Phase** 0 · **Depends on** APP-CONCEPT v2 and the brief · **Refs** 07 D1–D13 and UD-READY; sections 01–09
- **Goal:** the full technical design and the full UI design exist and are accepted **before any code** (APP-CONCEPT §5 Step 0).
- **Contents:** (1) design sections 01–09 in `Desktop\USJ-Covoiturage\design\`, cross-checked: one names register (every table, RPC, setting, file and step id, with its owning section), and every cross-section conflict listed in the sections' Open questions either resolved by the student or left on its stated default; (2) 07's UI design process D1–D13 (brand inputs, screen inventory and flows, foundations and `tokens.json` v1, component library, wireframes, map style, hi-fi mock-ups with all states, for the core and for **every extra X1–X7 at F2** (S0-26; 07 UI-12, §12.6 item 4), icon and splash, clickable prototype, the 5-person hallway test, the copy pass, the accessibility pass on the mock-ups); (3) `demo-script.md` v0: the scenes of the core loop (on CST, with one "Where to?" scene for a second campus, §9.2; campus update of 2 Oct 2026), then one block per extra, each scene mapped to brief rows and to 05 §19.2 flow ids; (4) the e-mail to M. El Bitar sent by the student on Mon 28 Sep, 08:30.
- **Done when:** (1) every section has its Open questions and New names; (2) the names register (`design/00-DESIGN-INDEX.md` §5 glossary and §11 old → new list) has no two names for one thing; (3) 07 §12.6 UD-READY is signed by the student, with every extra X1–X7 at F2 (S0-26); (4) the student has read this step sequence and accepts it.
- **Evidence:** the signed UD-READY record, the canvas sources and PNGs (07 §12.6 item 10), the names register (`00-DESIGN-INDEX.md`), the demo script v0. They are moved into the repo at B01.
- **External:** e-mail item 4 (brand) → AT-3, default 07 §2's fallback; AI use is no longer asked (removed from the e-mail on Mon 28 Sep), so AT-6 fires only if USJ raises it. The hallway test needs five outside people (the student organises them).

### 10.5 Phase 1: foundations (B01–B22)

#### B01 · Repository bootstrap
**Phase** 1 · **Depends on** B00 · **Refs** 01 ARCH-1; 08 §23 P1.1 (part); 05 MOB-01 (repo part)
- **Goal:** the private monorepo with the conventions of §2 and no product code.
- **Contents:** (student) the private repo `cousj` with a README commit on `main`, cloned to `C:\dev\cousj`, repo-local identity and SSH signing. (Claude, on `step/b01-bootstrap`) the folder skeleton of §2.2; the pnpm workspace, `.nvmrc`, `packageManager`, `engines` and the `pnpm-workspace.yaml` settings of §2.3; `packages/config`; `.editorconfig`, `.gitattributes`, `.gitignore` (01 §6.5's list); `.githooks/` and `prepare`; `.claude/settings.json`; LICENSE, NOTICE, SECURITY.md (contact placeholder, 08 OQ-S11), CONTRIBUTING.md, CHANGELOG.md, README; `CLAUDE.md` (§8); the PR and issue templates, CODEOWNERS; the docs skeleton (headings only for TD, IG, DG, UG, and the SD outline of 08 §24); `docs/concept/` (the brief, its addendum `00-brief-addendum-2026-10-07.md` and APP-CONCEPT v2; amended Wed 7 Oct 2026); `docs/design/` (all design sections, the UD-READY record, the PNG exports); `design/canvas/` (the canvas sources) and `packages/design-tokens/` (Step 0's `tokens.json`, `contrast-pairs.json` and `scripts/contrast-check.mjs`), all copied from `ui-design/`; `docs/steps.md` generated from `design/BUILD-STEPS.md` (the reconciled §10); `docs/rcm.yaml` seeded with every brief row id and the addendum rows of `BUILD-STEPS.md` §10.2 (amended Wed 7 Oct 2026); decisions-log, AI-USAGE.md, dev-log, devices.md, `external/questions-status.md`; every `.env.example` of 01 §6.2 (names only); `env:check`, `profile-guard`; `tools/doctor.ts` stub.
- **Done when:** (1) `git rev-parse --show-toplevel` prints `C:/dev/cousj`; (2) `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `format:check`, `docs:check` and `env:check` pass on Windows; (3) the pre-push hook refuses a push to `main`; (4) the commit-msg hook refuses a malformed message; (5) the pre-commit hook blocks a planted fake secret (then removed); (6) a denied Claude command is refused and `.env.example` is still editable; (7) `docs/steps.md` lists B00–B114. Every item with its pasted output.
- **Evidence:** the PR's outputs and a tree listing.
- **External:** the GitHub account and the Student Pack are the student's; with Pro pending, protection arrives in B02 or later.

#### B02 · CI skeleton, security floor and branch protection
**Phase** 1 · **Depends on** B01 · **Refs** 08 §18, §23 P1.1; 01 §6.5
- **Goal:** every PR goes through `pr-checks` (§5.2) with the security floor of 08 §18, and `main` is protected.
- **Contents:** `pr-checks.yml` (`static`, `unit`, a placeholder `db`, `ci-ok`), `labeler.yml`, skeletons of `nightly.yml` and `weekly.yml`; `tools/ci/versions.json` with checksums; `security/gitleaks.toml` with 08 §22.3's PII rules; Semgrep default rulesets (custom rules arrive with the code they target); osv-scanner, `pnpm audit`, zizmor, actionlint; `dependabot.yml` (npm, github-actions, docker; cooldown; groups; the Expo, React Native and React majors ignored); the PR-title, no-skipped-tests and licence checks; the SBOM tool choice (an ADR). (Student) the ruleset on `main` (§2.9) and the labels (§2.11).
- **Done when:** (1) a planted secret on a throwaway branch turns `static` red, and the fix turns it green (run links); (2) a canary failing job turns `ci-ok` red while the other jobs pass; (3) every `uses:` is SHA-pinned (zizmor 0 findings); (4) the ruleset refuses a direct push to `main` (the student's screenshot), or its pending state and date are logged; (5) PR wall time ≤ 10 minutes and the billed minutes recorded in the TD's CI chapter.
- **External:** GitHub Pro. Default until it is active: the hook and the deny rules, and the 2,000-minute budget of §5.10.

#### B03 · Local backend stack and the `db` job
**Phase** 1 · **Depends on** B02 · **Refs** 01 ARCH-2 (CLI part), §5.2; 02 §1; 08 §7.5
- **Goal:** the Supabase CLI stack and the sidecar compose run on the PC and in CI, with a working pgTAP job.
- **Contents:** `supabase init` and `config.toml` (every auth method off; email, phone and anonymous sign-up off); the baseline migration (02 §1.1's extensions; schemas `private` and `svc`; 02 DM-3's default-grant revokes; and, per 02 §13.3 P1-DB-1 (critic pass), `app_settings` with its public rows, `get_public_config()`, `private.audit_log` with `private.audit()`, and `private.job_runs`, so B08 can read the public config and B09's role RPCs can audit); `docker-compose.dev.yml` joined to `supabase_network_cousj` with placeholder Keycloak and OSRM services (filled in B07 and B15); `dev:up`, `dev:down`, `dev:doctor` and `tools/doctor.ts` (01 §5.2); splinter vendored with `db:advisors`; `db:lint`; `tools/checks/sql-conventions.ts`; the real `db` job; the test-helper install mechanism (§4.3 [U]); the `stack-parity` guard.
- **Done when:** (1) `pnpm dev:up` then `pnpm db:test` pass on the PC; (2) the `db` job passes in CI in under 8 minutes; (3) splinter reports 0 ERROR; a canary migration that creates a table without RLS makes `db:advisors` and `sql-conventions.ts` fail (red output), and is then removed; (4) `pnpm dev:doctor` is all green.

#### B04 · Mobile app scaffold
**Phase** 1 · **Depends on** B03 · **Refs** 05 MOB-01, §18; 01 ARCH-3
- **Goal:** a blank Expo SDK 57 app that builds and runs on the emulator and the borrowed phone, with the test and i18n rails in place.
- **Contents:** `apps/mobile` (Expo Router skeleton, 05's `src/` layout, TypeScript strict); `app.config.ts` as in 05 §18.2 with 01 §7.3's identifiers; `eas.json` with the four profiles; `plugins/with-dev-cleartext.ts` and `cleartext-guard`; `lib/env.ts` (zod); `packages/i18n` with `i18next-cli` and the pseudo-locale; Jest + RNTL; the ESLint rules of §2.6 and the accessibility-plugin decision; the About screen (version, build number, SHA); Maestro pinned with a `launch` smoke; `docs/devices.md` filled in (the phone's model and Android version); Maestro on API 36 tried and recorded in an ADR.
- **Done when:** (1) the development build runs on the API 34 emulator and on the borrowed phone (clip); (2) `pnpm --filter @cousj/mobile test` passes; (3) the i18n check fails on a planted raw string, then passes; (4) `cleartext-guard` fails on a planted exception in a staging config, then passes; (5) the development and staging variants install side by side on the phone; (6) Maestro `launch` passes on API 34 and the API 36 result is recorded.

#### B05 · UI foundations: tokens, theme and primitives
**Phase** 1 · **Depends on** B04 · **Refs** 07 UI-5, §3, §5, §11, §12.7; 05 §4.6
- **Goal:** the design tokens and the base components every screen will use, with contrast and accessibility tests.
- **Contents:** `packages/design-tokens` (the UD-READY `tokens.json`, `contrast-pairs.json`, the build to the React Native Paper theme, the console CSS variables and the map colours; `tokens:build`, `tokens:test`, `tokens:check`); 05 §4.6's primitives, each with an RNTL test of role, label, state and 48 dp size; the standard state components (loading, empty, error, offline, permission); a gallery screen for screenshots.
- **Done when:** (1) `tokens:test` passes, and a planted failing pair turns it red; (2) every primitive has its RNTL accessibility test; (3) gallery screenshots at 360 and 320 dp and at font scale 1.0 and 2.0 on the emulator (07 §12.7) show nothing cut off.
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.9; 07 §5.1):** on the map screens the ActionBar is one white slab with the map sheet (#FFFFFF, a 1 dp #DCDCE6 line between the sheet and the bar, its white running down over the 24 dp gesture area or the 34 pt home indicator: 104 dp on Android, 102 pt on the iPhone), not 07 §5.1's "elevation.level2" bar; that form is built with the three-height sheet in B27 (05 MOB-05). Whether the ActionBar on the screens without a map (forms) takes the same white and line is open (07's design step D4). *Settled Wed 11 Nov 2026 by the student ("Same white slab and line"; recorded Thu 12 Nov 2026 with B05b part 3, 07 §5.1): the forms take the same white bar and 1 dp line; B05b builds that form, B27 the map one under `AppBottomSheet`.*
- **Amended Sat 10 Oct 2026 (S0-67; 07 §5.9, §5.10):** two more primitives: `StatusStrip` (radius 8, the container colour, a 2 dp bottom border in the darker tone, a 16 icon, 12/16 semibold text; kinds `test`, `warning`, `info`; a strip that acts is itself a 48 dp button with "Review" and a chevron) and `ConfirmSheet` (a modal sheet from the bottom with a scrim: the TEST MODE strip under X6 test mode, the title, the object, the consequence strip, the action button over the way-out button, both 56 dp; the scrim, back and a swipe down keep). `TestModeBanner` and `LateCancelNotice` are built as `StatusStrip`s; `AppSnackbar` takes the inverse colours, 8 above the `ActionBar`.
- **Amended Sat 10 Oct 2026 (S0-68; 07 §5.2):** `RouteCard` replaces `DirectionToggle` in the primitives (two pressable rows with captions, a dotted line between the marks, a 48 dp swap button that flips the direction and is announced); `AppTextField` is outlined (1 dp `#767680`, radius 16, 2 dp navy while typing, the counter under the end edge); `AttestationItem` uses `mode="android"` on both phones (Paper's iOS checkbox is invisible while unchecked).
- **Amended Sat 10 Oct 2026 (S0-69; 07 §5.5, §5.7):** `StatusChip` draws its icon and word in the state's ink colour with no pill (the mapping from container to ink in 07 §5.7); `TripRow` joins the primitives (the role's icon tile, the place, the secondary line, the state, a chevron; rows grouped by day in white radius-16 groups).
- **Amended Sat 10 Oct 2026 (S0-70; 07 §5.9, §5.11):** `StatusStrip` gains the `neutral` (offline) and `error` (failed refresh, acting with "Try again") kinds; `OfflineBanner` is the neutral strip with 05's S-OFF text and no Retry; `ErrorState` for a list with nothing loaded takes the `EmptyState` form with an outlined Try again and "Get help" at the bottom; `Skeleton` uses `skeleton` / `skeletonHighlight` (`#E6E7EE` / `#F3F4F8`).
- **Amended Sat 10 Oct 2026 (S0-71; 07 §5.5, §5.9):** `TripRow` is a card per trip with its state centred in a footer under a 1 dp `#ECECF2` line, and its secondary text on two lines (the time over the person or the passengers, 4 apart); the error `StatusStrip` ("Couldn't refresh." + "Try again") uses the secondary size (14/20, 15/20 on the iPhone) and a 20 icon.
- **Amended Sun 11 Oct 2026 (S0-76; 07 §3.2.3, §5.1):** tokens v1.10: `ext.link` is navy `#232C69`; the `text` button and every link use it (the wrapper's textColor override now equals `primary`); the contrast check covers 97 pairs.
- **Split Tue 10 Nov 2026 (S0-164; decided by Claude on Tue 10 Nov 2026 under the student's standing instruction to continue with the recommended option (the student had been asked twice and had not answered); confirmed by the student on Wed 11 Nov 2026; `BUILD-STEPS.md` B05, which holds it in full):** **B05a · Token package** (`@cousj/design-tokens`: the generator, the committed `dist/`, the contrast test, `tokens:check`) builds only from `tokens.json` (UD-READY item 2, met by S0-160) and draws no screen or component, so it starts before the UD-READY signature; **B05b · Theme, primitives and gallery** (everything that draws, the icon map `icons.ts` included) still waits for the signature (S0-145, where "B05" reads "B05b" since S0-164).

#### B06 · iOS simulator build lane
**Phase** 1 · **Depends on** B05 · **Refs** 01 ARCH-11 (build part), AR-9, §16; 05 MOB-01 (iOS); 08 §23 P1.8
- **Goal:** the app builds for the iOS simulator in the cloud, boots and is filmed with its SHA.
- **Contents:** `codemagic.yaml` (§5.5); `ios-sim.yml` and the Codemagic API call; `tools/ci/ios-sim-run.ts`; ADR-0003 (Xcode version and the scene-support note of PLAN §4.5); `ios-fallback.yml` with the EAS `e2e` simulator profile; the small-device simulator check; the `simctl ui content_size` check.
- **Done when:** (1) a Codemagic run produces a video and a screenshot whose frame shows the commit SHA (link); (2) cold and warm minutes are recorded; (3) the EAS simulator build succeeds once and `maestro-ios` boots it, or the reason it cannot is recorded; (4) the older-runtime attempt is recorded [U].
- **External:** the Codemagic account (the student's, personal plan, no card).

#### B07 · Keycloak realm `usj-dev`
**Phase** 1 · **Depends on** B03 · **Refs** 01 §8.2, ARCH-2; 08 §5.1–§5.2 · security-critical
- **Goal:** the fictitious identity provider with Entra-shaped claims, for local, CI and staging.
- **Contents:** `infra/keycloak/realm-usj-dev.json` (client `cousj-supabase`, confidential, no PKCE on the GoTrue ↔ Keycloak leg; five flat protocol mappers `tid`, `oid`, `acct`, `xms_edov`, `roles` with "Add to userinfo" on, 01 §8.2; amended Wed 7 Oct 2026, ADD-AUTH); the personas (the ≈ 40 seed members and the edge personas `guest.acct1`, `foreign.tenant`, `lookalike`, `no.oid`); `personas.example.md` with dev-only passwords, allow-listed in gitleaks for that file only; the login theme "Demo sign-in, fictitious accounts" (07 M02-D); the compose service with `--import-realm` and `KC_HOSTNAME` on the single issuer host; a claim-shape test against `packages/test-fixtures/claims.schema.json` (the contract of 08 §5.2).
- **Done when:** (1) the realm imports on `dev:up`; (2) the claim test gets a token for each persona and validates its shape (output); (3) each edge persona carries its planted bad value; (4) gitleaks passes.

#### B08 · Sign-in on Android
**Phase** 1 · **Depends on** B07 · **Refs** 05 MOB-02; 08 §5.4, §5.7, §23 P1.2; 01 §5.2.3 · security-critical
- **Goal:** a Keycloak persona signs in on the phone through the system browser with PKCE; the session is stored securely; sign-out works.
- **Contents:** GoTrue's built-in Keycloak provider settings (01 §6.2 names, 01 §8.2 flat mappers); the provider-token discard with unit test T-AUTH-UNIT-02 (08 §5.7; added Wed 7 Oct 2026, ADD-AUTH); the app's boot state machine; LargeSecureStore; screens M01–M04; sign-out everywhere; Maestro `auth-01` and `auth-03`; an integration test that the sign-up and anonymous endpoints refuse (PT-AUTH-01/02).
- **Done when:** (1) `auth-01` and `auth-03` pass on the emulator and on the phone (clip); (2) PT-AUTH-01/02 are refused (output); (3) the session lives in secure storage (unit test); (4) sign-in uses the system browser (Custom Tabs / `ASWebAuthenticationSession`), never a WebView.
- **Amended Sun 11 Oct 2026 (S0-73; 05 M02–M04; 07 §5.11):** the sign-in button is busy only until the browser opens; M03 renders the "Signing you in…" screen (USJ's logo, a small navy spinner, the text) until the boot state's first screen; M04 is the plain refused page (icon tile, headline, one generic line, **Try another account** with `prompt=select_account`, Help); M02 cancelled shows the grey line, M02 offline the neutral strip "You're offline." with the button greyed and its reason.
- **Amended Sun 11 Oct 2026 (S0-74; 05 M02, M04):** no `(auth)/refused.tsx` route: `not_eligible` and `access_denied` return to M02 with no session kept, the red error `StatusStrip` without its bottom line (14/20, 20 icon) between the headline and the button (S0-75) with 05 §4.4's text, and the sign-in button using `prompt=select_account`; Maestro `auth-0x` checks a guest-shaped user lands there.
- **Amended Sun 11 Oct 2026 (S0-75; 05 M02):** M02 is a white page in the student's layout: no map picture in `assets/` and no image to load; USJ's logo (200 wide) centred in the upper middle, the headline, the box (refused, offline), the sign-in button, the members line (or a state line) under it, the links alone at the bottom.
- **Amended Sun 11 Oct 2026 (S0-82; 05 M01):** M01's server-unreachable state reuses the splash layout: the USJ logo, "We can't reach CoUSJ right now.", Try again (filled, full width) and Help (text button).

#### B09 · Auth hooks, identity links and roles
**Phase** 1 · **Depends on** B08 · **Refs** 08 §5.5–§5.6, §5.12, §23 P1.2–P1.3; 03 §1.2 · security-critical
- **Goal:** only eligible USJ identities get an account, and privileges come from `user_roles`, never from the token's user data.
- **Contents:** `faculties`, `profiles` and `profile_private` (the rows the Custom Access Token hook creates at first sign-in; moved here from B11 by the critic pass, per 02 §13.3 P1-DB-2), `private.session_sso`, and `private.in_ride_context` / `rls_in_ride_context` with the "self" branch only (B31, B33 and B35 add the other branches); `private.hook_before_user_created` and `private.hook_custom_access_token` (08 §5.5); `private.identity_links`; `user_roles`, `private.has_role`, `admin_grant_role` / `admin_revoke_role` (06; step-up, audited); the bootstrap-admin script; the Entra-shaped fixture; the allowed tenants as `app.auth_allowed_tids` set by the deploy script (01 §6.1); Maestro `auth-02`; the integration-test JWT helper (§4.4) and the confirmation of the local signing-key format.
- **Done when:** (1) T-HOOK-BUC-* and T-HOOK-CAT-* pass (foreign tenant, guest, look-alike domain and missing `oid` refused; editing `user_metadata` changes nothing); (2) the Entra-shaped fixture passes both hooks; (3) hand-written pgTAP for `profiles`, `profile_private` and `user_roles` and PT-BFLA-01 pass (B10 then regenerates them from the matrix); (4) `auth-02` passes; (5) the line-by-line session is recorded.

#### B10 · Persona matrix harness
**Phase** 1 · **Depends on** B09 · **Refs** 08 §7, §23 P1.4 · security-critical
- **Goal:** the generated RLS and RPC test harness exists and is proven to catch a wrong policy.
- **Contents:** `supabase/tests/fixtures/personas.sql` (08 §7.1); the basejump helpers installed only locally and in CI; the `rls-matrix.yaml` and `rpc-matrix.yaml` skeletons; `security/rls-gen.ts`, `security/matrix-coverage.ts`, `security/config-check.ts`; the canary job (*from Fri 27 Nov 2026 a step of the `db` job*); the drift test between `personas.sql` and `packages/test-fixtures/personas.json`; `tools/checks/rpc-coverage.ts`.
- **Done when:** (1) the canary run fails and the main run passes, both linked (08 §7.5); (2) the coverage check fails on a planted uncovered table; (3) the pgTAP part of `db` stays under 6 minutes; (4) `config-check.ts` proves schema `tests` is absent from a staging-style database.
- **Amended Tue 10 Nov 2026 (S0-163):** check (1)'s canary run and main run are local runs whose outputs are pasted in the step record (§4.3); no pull request is opened for the failing run.

#### B11 · Identity, consent and settings schema
**Phase** 1 · **Depends on** B10 · **Refs** 02 §2 (P1 rows), §6; 03 §1, §9 P1; 08 §23 P1.4, §13.4 · security-critical
- **Goal:** the Phase 1 tables of section 02 exist test-first, with RLS, grants and inventory rows.
- **Contents:** `attestations`, `consents`, `legal_documents`, **`blocks`** (the table and `private.block_set` / `is_blocked_between` / `rls_block_set`, moved forward from B39 by the critic pass so later SQL functions can reference them; the block RPCs stay in B39), `campuses` (the table, and its 9 reference rows of 02 §14.1 in `supabase/seed.sql`, from `docs/design/campuses.json`: every one active (index S0-30, OQ-EB-36), each with its reference point, not a gate, and its OSM outline as the geofence, or null where OSM has none, so 04's 300 m circle applies; campus update of 2 Oct 2026), `places` (`route_cache` comes with routing in B15), the 03 §1.6 rows of `app_settings` (every `features.*` false; the table itself and `audit_log` come from B03, `profiles` and `profile_private` from B09); 03 §1's helpers (`assert_*`, `idem_*` with `idempotency_keys`, `emit`, `audit`, `setting`, `lock_key`) and `job_runs` as 03 §9 lists them for P1; the matrix rows (drafted by Claude, decided by the student); `data-inventory.yaml` rows; `security/inventory-check.ts`; `tools/docs/erd.ts`.
- **Done when:** (1) the matrix is 100 % for these tables; (2) T-GRANT-1 and T-SEC-1…4 pass; (3) UPDATE and DELETE on `audit_log` are refused; (4) the inventory check passes; (5) the ERD is generated; (6) splinter reports 0 ERROR; (7) the session is recorded.

#### B12 · Realtime plumbing
**Phase** 1 · **Depends on** B11 · **Refs** 01 ARCH-7, §12; 02 §7.2; 08 §6.8, §23 P1.5 · security-critical
- **Goal:** private Realtime topics with one policy per prefix, proven on the `user:` topic.
- **Contents:** the Realtime tenant settings (`private_only`, limits); the RLS policy on `realtime.messages` for `user:<uid>`; `private.broadcast` (status-only payloads, never a coordinate); the JWT refresh rule (`realtime.setAuth`, trap F14); the topic test harness (join as each persona).
- **Done when:** (1) a non-member receives 0 messages on another member's `user:` topic; (2) a public join is refused; (3) the channel survives a token refresh; (4) PT-RT-01 (user part) passes; (5) latency p50/p95 is measured (output). The `trip:` and `conversation:` topics arrive with their tables (B28, B35).

#### B13 · Push plumbing
**Phase** 1 · **Depends on** B12 · **Refs** 01 ARCH-8, §10; 03 §3.20, §9 P1; 08 §23 P1.5
- **Goal:** an outbox row written by an RPC reaches the phone as a generic push, exactly once, and the in-app inbox row is the source of truth.
- **Contents:** `notifications`, `notification_outbox`, `push_tokens`; `register_push_token` and `unregister_push_token`; `notify-dispatch` (batches of at most 100, idempotency, generic lock-screen texts from `packages/i18n`), `push-receipts`, `outbox-sweep` (`pg_net` on insert + a `pg_cron` sweep, trap F5); the `PushProvider` interface (01 AR-8); the fake Expo Push server for tests. (Student) the non-production Firebase project and the EAS push credentials (01 §10.3).
- **Done when:** (1) Deno tests pass (dispatch, idempotency, dead-token pruning); (2) 50 retried sends give 0 duplicates; (3) an outbox row from a test RPC reaches the borrowed phone (clip) with the generic text on the lock screen (screenshot); (4) p95 under 10 s over 20 sends (output).
- **External:** Firebase and Expo accounts (the student's, free).

#### B14 · Map foundation
**Phase** 1 · **Depends on** B13 · **Refs** 04 M-1; 01 §9.3, ARCH-4 (tiles); 07 §6; 05 MOB-05 (map part)
- **Goal:** the self-hosted map shows the member's area, every active USJ campus and the curated places with attribution, on Android and the iOS simulator.
- **Contents:** `tiles:build` (`lebanon.pmtiles`, which covers every campus; the `cousj-light` style of 07 §6, built from OpenFreeMap Liberty, calmed, with style D's overrides from `design/tools/map-lab/styles/variants.mjs`, index S0-21; glyphs, sprites); the MapLibre RN v11 `RouteMap` with route and stop layers and its list equivalent (07 DR-10); our markers as symbol layers above the base labels (driver start, my pickup, other riders, campus; 07 §6); visible attribution ("OpenFreeMap © OpenMapTiles Data from OpenStreetMap", 01 §9.3); spike S-MAP-1 (04).
- **Done when:** (1) the map renders on the phone and in an iOS lane screenshot, with every active campus marker shown; (2) the attribution is visible (Maestro assertion); (3) the network log shows no request to a third-party tile or style server (01 AR-6); (4) the map is `accessible={false}` with the stop list as its text alternative (05 §14), checked with TalkBack.

#### B15 · Routing and the ETA baseline
**Phase** 1 · **Depends on** B14 · **Refs** 04 R-1, R-2, §3; 01 ARCH-4 (OSRM), §9.1–§9.2; 08 §15.5, §23 P1.6
- **Goal:** OSRM and the quote function give routes, ETAs and the `promise_impossible` check, locally and in CI.
- **Contents:** the OSRM service with the Lebanon graph (`osrm:build`, access log off); the golden routes; `trip-quote` in publish mode and `svc.store_route_quote`; `route_cache`, and `route_quotes` with `trip_id` as a plain uuid (its FK to `trips`, and `svc.get_trip_for_quote`, come with `trips` in B28; critic pass); the ETA model and its time-of-day factors (04 §3); the traffic-provider adapter interface with the free default only (the commercial provider comes in B64); `packages/net` (`safeFetch`); route fixtures in `packages/test-fixtures/routes/`.
- **Done when:** (1) OSRM uses under 1.5 GB of RAM and route p95 is under 500 ms locally (output, 04 §3.9); (2) ETA-1 … ETA-6 pass (pgTAP, 04 §3.8); (3) the golden routes are within ± 10 %; (4) no coordinate appears in any log (04 T-PV2; PT-LOG-01, routing part); (5) Semgrep's `edge-fetch-safe` rule passes. *(As built Thu 24 Dec 2026: the check is `tools/ci/edge-fetch.ts`, in the unit tests, not a Semgrep rule; 08 §15.5.)*

#### B16 · Staging host and stack
**Phase** 1 · **Depends on** B15 · **Refs** 01 ARCH-5, ARCH-6, ARCH-7 (staging), §5.4 (§5.4.1, §5.4.6), §7, AC-ARCH-16; 08 §23 P1.7 · security-critical
- **Goal:** staging runs the production compose on a free host over TLS and changes only through the approved workflow.
- **Contents:** (student) the free host, in the order of 01 §5.6.3 (the student's answer of 28 Sep 2026: free options only; hosting order of 28 Sep: Oracle first; 01 AR-2): (a) the Oracle Cloud Always Free A1 (2 OCPU / 12 GB, inside the Always Free limits from the first day; the full profile, 24/7, no timer; the card verifies identity and is not charged; the home region chosen once, with care; on "out of host capacity", another availability domain or a later retry), with the Compute Instance Monitoring plugin on and the two Oracle alarms of 01 §5.4.6; else (b), only if (a) fails, the Azure for Students VM (B2als v2, 4 GB, static IPv4, the lean profile, the 07:00–23:00 timer); else (c) the PC with Tailscale Funnel, the demo backup; the free DuckDNS name (01 §7.1, OQ-3 answered: no domain; `sslip.io` fallback); the Docker install runbook. (Claude) `host-audit.sh` (with the no-load-generator check, 01 AC-ARCH-16); the vendored `infra/supabase-docker`; `infra/compose/docker-compose.yml` with the override and profiles (`pooler`; the full, lean and PC sets, 01 §5.4.4); `images.lock` (multi-arch digests); `Caddyfile.tmpl` (`PUBLIC_HOST_MODE`); `preflight.sh`, `deploy.sh`, `smoke.sh`, `dns-update.sh`; `deploy-staging.yml`; `staging-power.yml` (only if Azure); `demo-reset.sh` and the `staging-e2e` environment (§5.7); `ops-health`; the client-IP chain (`TRUSTED_PROXY_CIDRS`, `Sb-Forwarded-For` written by Caddy, GoTrue's forwarding setting, Envoy checked) and the keyless `/healthz` (01 §7.2); Keycloak on PostgreSQL with the `idp-dev` profile (01 §8.2) (added Wed 7 Oct 2026, ADD-SEC, ADD-TECH).
- **Done when:** (1) `host-audit.sh` passes; (2) a `deploy-staging` run approved by the student passes (link); (3) a Keycloak persona signs in to staging on the phone (clip); (4) testssl gives grade A; (5) the Realtime non-member test passes against staging; (6) preflight refuses a planted forbidden profile in production mode; (7) `demo:reset --target staging` finishes in under 30 s; (8) the chosen profile's measured peak RAM under the E2E suite fits the host (`docker stats`; on (a) the full profile within the A1's 12 GB; only if Azure, lean ≤ 3.6 GB, else retry (a) or use (c) for the demo days); (9) after a host rebuild (or a DNS update to a new IP) the same persona signs in with no app rebuild and no redirect-URI change (the stable issuer, 01 §5.6.3); (10) **on option (a)**: the A1 is inside the Always Free limits (2 OCPU / 12 GB), the Compute Instance Monitoring plugin is on, both Oracle alarms exist and a test e-mail arrived, and `host-audit.sh` finds no load-generator process (01 AC-ARCH-16, first part; hosting order of 28 Sep 2026); (11) **only if Azure (option b)**: `staging-power` has started and deallocated the VM on its UTC schedule (two logged runs; the Azure CI schedules of §5.1 fall inside that window; verifier fix, 28 Sep 2026); (12) spike S-EDGE-1 recorded (GoTrue's forwarding setting takes effect; Envoy passes `Sb-Forwarded-For` unchanged; on the PC host, what Funnel forwards), PT-RATE-05 passes on staging, PT-RATE-06 passes in `compose-smoke`, and `GET /healthz` answers 200 with no key (01 AC-ARCH-17; added Wed 7 Oct 2026, ADD-SEC).
- **External:** $0 (01 §17): Oracle Always Free (card for identity only, not charged), else the Azure for Students credit (no card), else the PC; DuckDNS (free). No paid server, no domain. APP-CONCEPT §2's cloud-credit option carries the backups and the Entra test directory, and staging itself only if Oracle fails (01 AR-3).

#### B17 · Staging operations: errors, watchdog, backups
**Phase** 1 · **Depends on** B16 · **Refs** 01 ARCH-9, ARCH-10, ARCH-12, §5.4.6, §13, §14, AC-ARCH-16
- **Goal:** staging is monitored, its errors are tracked without personal data, and it can be restored.
- **Contents:** GlitchTip with scrubbing, optional in staging (01 §14.3: on in the full profile, option a; off in the lean profile, only if Azure, and on the PC, where the scrubbing is proven against the `compose-smoke` instance); the log-grep test PT-LOG-01 wired for the nightly; `ops-health`; the watchdog probe `uptime-probe` (01 §14.4; Uptime Kuma optional, 01 AR-3) and, on option (a), the idle watch of 01 §5.4.6 (the `ops-health` check `idle_margin`, sampled by the backup job's container; the probe's daily check; hosting order of 28 Sep 2026); `backup.sh`, `restore.sh`, `restore-drill.sh` and the off-site repository (Azure Blob; only if Azure hosts staging, copied to a free target before the credit ends, 01 §13.1); the weekly `compose-smoke` job.
- **Done when:** (1) a test error reaches GlitchTip with no personal data (screenshot; staging's GlitchTip on option (a), or `compose-smoke`'s when staging is lean or on the PC); (2) the watchdog probe e-mails an alert on a stopped service; (3) **on option (a)**: `ops-health` reports `idle_margin`, and a planted floor above the measured value makes the probe's daily run fail (01 AC-ARCH-16; the first full week's `MemoryUtilization` chart is recorded at G-F, B22, so B18 does not wait a week; verifier fix, 28 Sep 2026); (4) a restore drill restores the demo data into a scratch database and the smoke passes (transcript); (5) `compose-smoke` passes in CI.
- **External:** Azure for Students (the student's; no card [V, 01 §5.6.1]) for the backup blobs; on option (a), Oracle Monitoring and Notifications (Always Free [V]); GitHub Pro minutes for the probe.

#### B18 · Console scaffold and hosting
**Phase** 1 · **Depends on** B17 · **Refs** 06 CON-1, §13; 01 §7.2 · security-critical
- **Goal:** the console shell builds, is served by Caddy with a strict CSP, and has its test jobs.
- **Contents:** Vite, React and shadcn/ui; the tokens from `packages/design-tokens`; the shell and shared components; `VITE_*` config and `get_public_config()`; the console site in the Caddyfile; the nonce pipeline; GlitchTip wiring; the `console-e2e` job; the console part of `deploy-staging`.
- **Done when:** (1) Playwright on the shell passes in three browsers with axe at 0 serious and 0 CSP violations; (2) the header test passes (no `unsafe-inline` or `unsafe-eval`, HSTS, `frame-ancestors 'none'`); (3) the console is deployed to staging.

#### B19 · Console sign-in and MFA
**Phase** 1 · **Depends on** B18 · **Refs** 06 CON-2, §4 · security-critical
- **Goal:** only staff reach the console, with MFA and session limits.
- **Contents:** 06 §4: `admin_whoami`, `admin_session_start`, `private.require_staff`, `/no-access`, idle and absolute timeouts; spike S-CON-1 (MFA after OIDC sign-in).
- **Done when:** (1) a non-staff persona lands on `/no-access`; (2) MOD and ADM reach their pages only; (3) the timeouts are tested; (4) the storage assertions of 06 R-5 pass; (5) the session is recorded.

#### B20 · Console audit log
**Phase** 1 · **Depends on** B19 · **Refs** 06 CON-3, §17; 08 §13.4
- **Goal:** every staff action is visible in an append-only audit trail.
- **Contents:** `admin_list_audit`, `admin_entity_audit`, `AuditTrail`, the audit catalogue test (06 §17).
- **Done when:** (1) every staff RPC so far writes exactly one audit row (pgTAP per RPC, 06 R-4); (2) the page lists them (Playwright + axe).

#### B21 · End-to-end lanes
**Phase** 1 · **Depends on** B20 · **Refs** 01 ARCH-11 (rest); 05 MOB-02 (iOS), §19.2; PLAN trap F3
- **Goal:** the nightly Android lane and the iOS sign-in evidence run against staging, and trap F3 is settled.
- **Contents:** `android-e2e.yml`; the nightly jobs (`changed` with the staging-SHA check, `nightly-android-e2e`, `log-grep`, `security-deep`); `tools/ci/maestro-run.ts` (retry, recording, flaky report); `e2e/maestro/quarantine.yaml`; the iOS lane running `auth-01` against staging with the F3 fix; the weekly `android-compat` and `pseudo-locale` jobs.
- **Done when:** (1) three consecutive nightly runs pass (links); (2) an iOS simulator video of `auth-01` shows the SHA; (3) the F3 option is recorded in an ADR; (4) the measured minutes replace the estimates in the TD.

#### B22 · Foundations gate (G-F)
**Phase** 1 · **Depends on** B21
- **Goal:** the rails the core needs are proven.
- **Checks:** (1) sign-in on the phone and in the iOS simulator; the edge personas refused; (2) the matrix harness with its canary; (3) a Realtime non-member gets 0 messages on staging; (4) push p95 under 10 s with 0 duplicates; (5) the map and a Kaslik → CST route on the phone; (6) staging over TLS, deployed only through the approved workflow, restorable, monitored; on option (a), the first full week's lowest hourly mean of Oracle's `MemoryUtilization` recorded (screenshot; ≥ 30 % expected; a lower genuine reading is recorded as a risk and handled as 01 §5.4.6 says, never with synthetic load; 01 AC-ARCH-16; verifier fix, 28 Sep 2026); (7) the console shell with sign-in and the audit log; (8) the nightly and weekly lanes green; (9) the TD architecture and environments chapters v1 and the ADRs so far; (10) the minute budgets measured.
- **Evidence:** `docs/gates/G-F.md`; tag `v0.1.0` (the student).

### 10.6 Phase 2: the core (B23–B48)

The core is the brief plus the matching concept (APP-CONCEPT §5 Phase 2). Each step extends the seed with the rows its feature needs, adds its Maestro flows to `suites/core.yaml`, and adds its matrix rows before its migration.

#### B23 · Seed v1 and the demo reset
**Phase** 2 · **Depends on** B22 · **Refs** 02 §14; 08 §22
- **Goal:** a deterministic fictitious dataset that every later step extends, and a fast reset.
- **Contents:** the generator of 02 §14: the ≈ 40 fictitious members (students, teachers, PSG: the seed keeps the mix, index S0-18) matching the Keycloak personas; **every USJ campus** (the 9 reference rows of B11, campus update of 2 Oct 2026); curated places (≈ 50) across Kesrouan, Metn and Beirut plus about 3 near each regional campus (Tripoli and Koura, Saida, Zahlé; 02 §14.4); the pinned `route_cache` rows for every seed place to and from every active campus (01 OQ-8) and the per-campus snapshot routes of §4.7; the holiday calendar (national dates with `campus_id` null = every campus, plus one campus-only closure for RU-HOL); `db:reset` and `demo:reset` for `local` and `staging`; the PII scan over the seed; the production refusal of seed sentinels. Trips (≈ 60) arrive with B28 and B29.
- **Done when:** (1) two runs produce byte-identical output; (2) `demo:reset --target staging` finishes in under 30 s; (3) the PII scan passes; (4) `preflight.sh` in production mode refuses a seeded database (T-SEED-*); (5) every active campus has its pinned routes and its snapshot route recorded in `golden/routes.json`.

#### B24 · First run: onboarding, 18+, charter and driver attestation
**Phase** 2 · **Depends on** B23 · **Refs** 05 MOB-03; 03 §1.2, §9 P1; 08 §5.10, §20.8
- **Goal:** a new member confirms 18+, accepts the charter and privacy notice, and can attest a licence and insurance before driving; no document is stored.
- **Contents:** 05 MOB-03's screens (onboarding, the driver attestation, the restricted, update-required and not-found screens, the error catalogue, the standard states, the environment ribbon; no faculty, role or campus step: 05 M05b is retired and the gate is 18+, charter and privacy notice only, 03 §4.1, campus update of 2 Oct 2026); `confirm_age_18`, `accept_legal_document`, `attest_driver`, `withdraw_driver_attestation`, `record_consent` (02 names, 03 §4.1 behaviour); versioned consents and attestations.
- **Done when:** (1) `private.assert_active_member` refuses every member RPC before onboarding (pgTAP); (2) T-CONS-* and T-ATT-* pass; (3) `onb-01` passes; (4) every error code has its English string (unit test); (5) 03 T-ONB-1's onboarding part passes: a member with only the 18+ attestation and the charter and privacy consents, and no faculty or role, passes `assert_active_member` (its search-row part runs in B30 and B32, where the search RPCs are created, §10.1).
- **Amended Sun 11 Oct 2026 (S0-77; 05 M05–M07):** no `(onboarding)/age.tsx`: M06's button calls `confirm_age_18` and `accept_legal_document` (charter, privacy notice) in one tap; "I'm under 18" shows the explanation and Sign out; the two steps share a top-aligned layout with a two-segment progress bar; Maestro `auth-01` goes M06 → M07 → Home.
- **Amended Sun 11 Oct 2026 (S0-78; 05 M06, M07, M21, M27):** first run is M06 alone: a scrolling terms region, two checkboxes, Continue (disabled until both; calls `accept_legal_document` ×2 and `confirm_age_18`) and Sign out; the notifications pre-prompt is a sheet shown once, at the first request (M27) or publish (M21); Maestro `auth-01` goes M06 → Home.
- **Amended Sun 11 Oct 2026 (S0-79; 05 M08):** M08 reuses M06's layout (headline, small line, two checkbox rows, the two facts, Confirm at the bottom, disabled until both); opened from "Offer a ride" it returns to the draft; the attested state shows the date and an outlined red Withdraw, disabled with its reason while the member has upcoming trips as a driver.
- **Amended Sun 11 Oct 2026 (S0-80; 05 M08, M15):** no attested-state page: M15's Driving row reads "You can offer rides" once attested and opens a `ConfirmSheet` ("Stop offering rides?", Withdraw calling `withdraw_driver_attestation()`, Keep offering rides); Withdraw is disabled under an info `StatusStrip` "Cancel your upcoming trips first." while the member has upcoming trips as a driver; before attesting, and after withdrawing, the row opens M08.
- **Amended Sun 11 Oct 2026 (S0-81, replacing S0-80; 05 M08, M15):** no Driving row on M15 and no withdraw sheet; M08 (route `app/(app)/driver.tsx`) is reached only from the publish flow when `attest_driver` is missing or its version is old, then returns to the draft; `withdraw_driver_attestation` is not built.
- **Amended Sun 11 Oct 2026 (S0-82; 05 M09, M10):** M10 reuses the splash layout (logo, sentence, Update or Try again, the X5 Emergency text button at the bottom); M09 reuses M06's page layout: the headline, the grey date and reason line and trips line, three list rows (M60, M61, M67) and an outlined Sign out at the bottom.
- **Amended Mon 12 Oct 2026 (S0-88; 05 M06, M11):** after M06's Continue the app lands on Home and presents the "How CoUSJ works" sheet once (a `BottomSheetModal` with `enablePanDownToClose={false}`, no backdrop press, the Android back button ignored; "Got it" closes it and records that it was seen).

#### B25 · App shell, notifications inbox and push registration
**Phase** 2 · **Depends on** B24 · **Refs** 05 MOB-04, §12; 01 §10
- **Goal:** the tab shell with the in-app inbox as the source of truth, push registration and notification routing.
- **Contents:** tabs (shells; M11 Home in layout A, the map with the "Where to?" card, is built in B30), bell and counts (amended Fri 9 Oct 2026, S0-62: the tab bar and top bars as 05 §3.3 and §4.10 now specify them: Android's Material navigation bar and white app bars, edge to edge; iOS 26's Liquid Glass tab bar and glass bar buttons; large titles on M12–M15 that collapse into the small bar on scroll; red count badges on the Trips, Requests and Chats tabs and on Home's bell); the inbox (05 M43); the in-context push pre-prompt; token registration; the `user:` channel; routing from a notification to its screen; deep links that only navigate (05 §12).
- **Done when:** (1) `notif-01` passes; (2) a staging push opens the right screen on the phone (clip); (3) invalid and foreign ids in deep links land on the not-found screen (`link-01`, first part).

#### B26 · Profile basics, help and about
**Phase** 2 · **Depends on** B25 · **Refs** 02 DM-5; 05 MOB-13 (settings, help, legal); 08 §6.4
- **Goal:** the full name (index S0-34) and the "✓ Verified" milestone (S0-35, S0-38) shown only inside ride contexts, and "Signed in with a USJ account" once on the person card as plain text, never a badge; no member role anywhere (S0-19; the role is stored for console totals only, S0-37); faculty optional, entered by the member on the own profile and shown only there and on the person card (S0-20, S0-36); the help, legal and about screens.
- **Contents:** the profile (the name from the IdP, read-only; the optional faculty on M44 through `list_faculties`; no role shown: the role is stored for console totals only, 02 DQ-4, DQ-6, S0-37); the person card, visible only through `private.in_ride_context` (no directory, no profile search); `get_person_card` and `get_my_profile` return the boolean `verified`, true once `profiles.verified_at` is set (02 §5.5: this step adds the column and its reader `private.is_verified`, 02 §13.3; `false` for every member until B38 sets it, §10.1); settings, help/FAQ, legal and About/Credits (authors, licences, the map attribution and "Map style adapted from OSM Liberty (CC BY 4.0)", 01 §9.3; the full USJ logo, S0-27; the AI-use line).
- **Done when:** (1) the `profiles` matrix rows pass (an unrelated member reads nothing); (2) no phone field exists anywhere (schema test and Semgrep rule); (3) no member-facing DTO or screen carries a role or the `badge` column, and no card carries the faculty (schema test of the card DTOs and RNTL); (4) RNTL tests of every screen state, M35's in both Verified states (`verified` true: "✓ Verified" and its one line; false: nothing, no "New" tag; "Signed in with a USJ account" in both); (5) the person-card DTO carries the mark only as the boolean `verified`, never a date, reason or event (DTO schema test); (6) TalkBack notes.

#### B27 · Pin picker and location consent
**Phase** 2 · **Depends on** B26 · **Refs** 05 MOB-05 (rest), §10; 07 DR-9; 08 §20.8; research 09 §1
- **Goal:** pins are placed without dragging and without needing location; location is asked just in time, foreground only, with consent logged.
- **Contents:** the pin picker (tap, nudge, named places, recent pins; never drag-only); the departure-pin hint ("choose a nearby corner rather than your front door", APP-CONCEPT §2); the just-in-time explanation screen; foreground permission only (05 §18.2 blocks `ACCESS_BACKGROUND_LOCATION`); the consent record with its version; the location code-path guard.
- **Done when:** (1) `pin-01` passes and uses no `swipe`; (2) `priv-01` (the whole find → request path with location denied) passes; (3) the guard fails on a planted `requestBackgroundPermissionsAsync`, then passes; (4) the merged manifest contains no background-location permission (output); (5) `map-01`'s M17 part passes (the sheet changes height by its button, no `swipe`; the pinned action and the attribution visible at every height; 05 MOB-05).
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.6, §4.9, M17; 07 §5.1, §5.3, §5.10):** the three-height sheet (`AppBottomSheet`, 05 MOB-05) takes the chosen form, the same on all five map screens: the sheet and its ActionBar one white slab (#FFFFFF, a 1 dp #DCDCE6 line between them; the bar above the sheet in z-order on the map screens, the sheet's content scrolling under it; the bar 104 dp on Android with the 24 dp gesture area, 102 pt on the iPhone with the 34 pt home indicator); on the iPhone our own opaque sheet, not iOS 26's floating glass sheet; top corners 28 dp and 34 pt; three snap heights: the peek fitted to its content (on M17 the label and the drive time), half with the sheet's top at mid-screen (Android 400 of 800, iPhone 426 of 852), full with it under the back button and the attribution (Android 120, iPhone 150); the bar below the sheet at every height; the 48 dp chevron in the top-end corner of the handle row (Android: Material 3's drag handle, 32 × 4 dp in #46464F, centred in a 48 dp row, the content starting below it; iPhone: the system grabber, with a 48 pt row at the top); the map buttons above the attribution, hidden at full; the attribution 8 above the sheet and 8 from the end edge, moving with it. **Done when** also: (6) the `AppBottomSheet` RNTL tests expect three snap points (peek, half, full) and the chevron in the handle row; (7) `map-01`'s M17 part, (5), also checks the ActionBar (`<screen>.action`) visible below the sheet at every height, the expand button in the handle row and the map buttons gone at full (05 §19.2); (8) screenshots of M17 at the three heights, on Android and in the iOS simulator, show the bar below the sheet with the line between them and no part of the sheet over the bar. **Open**, for 07's design step D4 and this step: how `@gorhom/bottom-sheet` keeps three snap points (`enableDynamicSizing` off), whether the bar is the sheet's footer or sits outside it with `bottomInset`, the accessibility actions on the handle, and the chevron's visible label and accessible name (05 §4.9); the upward shadow (0 -2 14 rgba(17,26,85,0.12) as drawn) has no token yet.
- **Amended Mon 12 Oct 2026 (S0-92; 05 M17):** no Adjust panel or nudge buttons (tap-to-recentre is the single-pointer alternative); the hint shown on the first 3 opens then as an "About this point" row, with the copy key `pin.search_pickup_hint` for pickup and drop-off points.
- **Amended Mon 12 Oct 2026 (S0-93; 05 §4.9; 07 `AppBottomSheet`):** no chevron in the handle row; `handleComponent` is a pressable 48 dp area around the grabber that calls `snapToIndex(next)` (peek → half → full → peek) with `accessibilityRole="button"` and the label "Show more" / "Show less"; a Maestro check resizes the sheet by tapping only.
- **Amended Tue 13 Oct 2026 (S0-100; 05 M17; 07 `PinPlacer`, `DepartureMarker`):** the `DepartureMarker` is 28 dp with a 16 dp `car` glyph; for a driver's point the `PinPlacer` is that circle centred on the point, and the tip is `pin.departure_hint` ("People searching for your trip see this exact point.").

#### B28 · Publish a one-day trip
**Phase** 2 · **Depends on** B27 · **Refs** 03 §4.2; 02 §2 (`trips`, `trip_stops`); 04 R-2; 05 MOB-06 · security-critical
- **Goal:** a driver publishes a one-day trip to or from one USJ campus with a time promise and seats, and it appears with its route and stops.
- **Contents:** `trips` and `trip_stops` test-first (02 DM-6: open route and stops for members in good standing; stop owners' names only for participants); the publish RPC with the quote and the chosen campus (any active campus, picked under "Offer a ride", M16; one campus per trip, 03 DL-18; a closed campus → `not_found`); the time promise (to a campus: departure and latest arrival; from a campus: departure) and `promise_impossible`; the horizon, window and seat rules; the outbox events; the `trip:` topic policy; the publish screens (one-day path); the seed extended with one-day trips.
- **Done when:** (1) RU-HOR, RU-WIN and RU-SEAT, the promise checks and 03 T-CAMP-2 and T-CAMP-7 pass (pgTAP); (2) the matrix rows for `trips` and `trip_stops` pass; (3) `pub-01` passes on Android and in the iOS lane, for CST and for the second core campus (§4.5); (4) the trip page shows the route and the stops.
- **Amended Sat 10 Oct 2026 (S0-68; 05 M16; 07 §5.2):** M16's campus row, direction and point row are one `RouteCard` ("From" the start point, "To" the campus, the swap button for the other direction); its captions and empty prompts ("Where do you start?" / "Where are you heading?") are drawn with M16; no `DirectionToggle`.
- **Amended Tue 13 Oct 2026 (S0-100; 05 M16, M18):** M16 renders the route card and the time on one page (the day chips without a caption, "Leave at" / "At {{campus}} by" or "Leave {{campus}} at", the usual drive time from `trip-quote`), then M19 and M20: 3 steps; `publish/time.tsx` is not built; `publish_trip` is unchanged.
- **Amended Tue 13 Oct 2026 (S0-101; 05 M16, M18):** no standing hints under the time fields; `promise_impossible` and `horizon_exceeded` (`min_lead`) are field errors with the copy of 05's error table (S0-101), and Next stays off while a field is in error.
- **Amended Tue 13 Oct 2026 (S0-102; 05 M19, M20):** M19 is step 2 of 3 with the Seats row (`SeatStepper`, 1–4, default 3) and Next; the car, price and instant-booking rows arrive with B57, B71 and B90; M20 is step 3 of 3 (settled with section 7 D).
- **Amended Tue 13 Oct 2026 (S0-103; 05 M20, M21):** M21 is the Published page: the 72 dp pale-teal disc with the teal check, "Your trip is published", the trip line, Find passengers now (→ M28), Add the return trip (after a to-campus publish; M16 prefilled from the campus, the same day and weekly choice, the time empty) and Done (→ M26); the first publish shows S0-78's notifications sheet over it while notifications are off and never asked.

#### B29 · Repeating trips
**Phase** 2 · **Depends on** B28 · **Refs** 03 §3, §6, DL-6, DL-8; 02 (`trip_series`, the holiday calendar); 05 MOB-06 · security-critical
- **Goal:** weekday-and-time series, one direction each, materialised up to 7 days ahead, skipping holidays.
- **Contents:** `trip_series` and its exceptions; the `materialise-series` job without the standing-booking renewal call (B37 adds it with `create or replace`, critic pass) and the `dst-reanchor` job; holiday skipping; the series path of the publish screens with the return trip prefilled; the seed extended to ≈ 60 trips.
- **Done when:** (1) RU-DST and RU-HOL pass; (2) the job is idempotent (two runs, same rows); (3) `pub-02` passes.
- **Amended Tue 13 Oct 2026 (S0-101; 05 M16, M18):** the repeat on M16 is one "Every week" switch for the chosen date's weekday ("Every {{weekday}} · holidays are skipped"); the app sends `p_repeat.weekdays` with one day (the server keeps accepting a set; 02 and 03 unchanged); the `WeekdayPicker` is not built.

#### B30 · Find: search and ranked results
**Phase** 2 · **Depends on** B29 · **Refs** 04 C-1, §2; 05 MOB-07; 08 §6.5, PT-VIS
- **Goal:** a passenger picks a campus and a direction on the "Where to?" card (M11/M22, recent campuses first: 02 `get_my_recent_campuses`), drops a pickup pin and gets the best drivers already making that trip, ranked by extra detour, then time fit within ± 30 minutes; only trips of that campus and direction are ever returned (03 DL-18).
- **Contents:** **M11 Home in layout A** (the full-screen map with every active campus, the `WhereToCard` with the recent campuses from `get_my_recent_campuses()`, the "Offer a ride" entry, the `ByUsjMark` *(superseded by S0-62, Fri 9 Oct 2026: there is no mark on Home; its header row holds only the bell, built in B25, 05 §3.3)*; S0-31, 05 MOB-07); `get_my_recent_campuses` (02 §7.1); `search_trips` (the SQL prefilter, ≤ 20 rows, 02 §7.1; filters E9 and E10 need `ride_requests` and `bookings`, so B31 and B33 add them with `create or replace`, critic pass), the `search-trips` Edge Function and `trip-quote` `refine` (insertion detour, ranking, degraded mode; 04 §2); the "Where to?" screen (M22, with the `CampusPicker`) and the results on the three-height map sheet (M23), each row with the driver's full name and `verified` (`profiles.verified_at is not null`, 02 §5.5; `false` for everyone until B38, §10.1); the ranking explanation.
- **Done when:** (1) 04 §2.10's cases, RU-MATCH, RU-CAMP and 03 T-CAMP-1 pass; (2) 04 §2.8's performance evidence (EXPLAIN; `search_trips` p95 ≤ 50 ms and `search-trips` end to end p95 ≤ 800 ms warm); (3) `find-01` passes (row 1's detour ≤ row 2's); (4) PT-VIS search cases pass; (5) `home-01` passes (a recent campus opens M22 with it chosen; every active campus listed, an inactive fixture campus absent; no role label); (6) `find-03`'s search part passes (a CST search never returns the CSM trip); (7) `map-01`'s M23 part passes (the driver row visible at peek); (8) 03 T-ONB-1's `search_trips` part passes (no role, badge or faculty field); (9) the result row's RNTL tests pass (`verified` true: a check icon after the name, accessible name "Verified"; false: nothing, no "New" tag).
- **Amended Fri 9 Oct 2026 (S0-63; 05 §4.3, §4.6; 07 §5.5, §8.4):** each M23 row is 05's TripCard (S0-58); its range is written with an en dash and a thin space (U+2009) on each side, "07:39 – 07:43 pickup", by one helper in `lib/time.ts` (05 §4.3), on one line wherever it fits; the seats chip sits at the end of the driver row, 12 dp before the chevron. **Done when** also: (10) the TripCard RNTL tests expect the exact text "07:39 – 07:43 pickup" (in code `'07:39\u2009\u2013\u200907:43'`, with the word joiners if they are chosen), never the closed "07:39–07:43", and the screen-reader text "between 07:39 and 07:43"; (11) the one-line check, at the sizes where the range fits on one line: there it never breaks after the dash, on the small-screen profile, on Android and in the iOS simulator (screenshots, since RNTL does not lay out text), by the mechanism this step settles with 07's design step D4 (a word joiner U+2060 after each thin space, or the line's `numberOfLines={1}`; U+2009 alone allows a line break, UAX #14 class BA); at font scale 2.0 (iPhone AX5: `tripTime` at 56 pt, the range about 393 px against about 333 pt of card, so it cannot fit even on a line of its own; and Android 200 %) how the range behaves is part of the same open point (07 §3.3: screens must work at the OS maximum, nothing cut; index S0-63 (5) (c)), and the check's expected result there follows that answer; (12) the chip check: with a short name and with a long name that wraps to two lines, the chip keeps the same place, the name follows 07 §3.3 (two lines, then an ellipsis, with the full name in the accessibility label) and the Verified check stays with its last word; (13) `find-01`'s range assertion expects the thin spaces (05 §19.2).
- **Amended Sat 10 Oct 2026 (S0-64; 05 §4.6, M11, M23; 07 §5.5):** the TripCard's first line ends with the driver's promise as the time "07:55" under a small label "Arrives by" (05's `trip.arrivesBy`; the caption role, iOS Caption 1 12/16 regular and Android `bodySmall` 12/16 400, 0.4 tracking, in `onSurfaceVariant` #46464F, right-aligned above the time), no longer "by 07:55"; the time keeps its size, weight and navy, on the range's baseline; the same on Home's next ride (M11). **Done when** also: (14) the TripCard RNTL tests expect the label "Arrives by" and the time "07:55" as two texts, the label above the time, never "by 07:55" on the card, and the screen-reader text reads the end as one phrase, "arrives by 07:55" (the tests expect only this phrase; the M23 card's full sentence is open: it still names the campus, S0-58, but where the campus sits around the phrase is not decided, 07 §5.5 and index S0-64); (15) `find-01`'s promise assertion expects "Arrives by" and "07:55" (05 §19.2). The M26 and M36 peek line keeps "by 07:55" (Step 0 section 3 sub-section B, the map sheet). *(Drawn by S0-66: the passenger's to-campus peek now shows "Arrives by" over "07:55" too; B31 and B38b below.)* At font scale 2.0 the label grows with the text; the Foundations-Type board draws the M23 card at AX2, Android 200 % and AX5 with "Arrives by" above "07:55" on its own line at the start of the card, start-aligned (at AX5 the label, Caption 1 at that size, is about 181 pt wide on one line, and the card grows from 508 to 559); whether the pair stays right-aligned once the line stacks is open and joins (11)'s open point (D4 or the build; index S0-64).
- **Amended Sat 10 Oct 2026 (S0-65; 05 §4.6, M11, M23; 07 §5.5):** the TripCard's first line is two rows: the labels "Pickup" at the start and "Arrives by" at the end on one line (the caption role, `onSurfaceVariant` #46464F), and under them the range "07:39 – 07:43" at the start and the time "07:55" at the end on one baseline; the word "pickup" no longer follows the range on the card; the first line is 44 tall at the default size (the 16 label line over the 28 range line); the same on Home's next ride (M11). **Done when** also: (16) the TripCard RNTL tests expect four texts, the label "Pickup", the range "07:39 – 07:43" (with (10)'s thin spaces), the label "Arrives by" and the time "07:55", and no "pickup" after the range on the card (this replaces (10)'s exact text "07:39 – 07:43 pickup" on the card only; (10)'s screen-reader text and (14)'s one phrase "arrives by 07:55" are unchanged; the M23 card's full sentence stays open, index S0-64 and S0-65); RNTL does not lay out text, so the shared label line and the shared baseline are not RNTL assertions (05 §4.6 gives the geometry); (17) `find-01`'s range assertion expects the label "Pickup" and the range with its thin spaces, and (15)'s promise assertion is unchanged (05 §19.2). The M26 and M36 peek line keeps "07:39 – 07:43 pickup · by 07:55" (Step 0 section 3 sub-section B, the map sheet). *(Drawn by S0-66: the passenger's to-campus peek now shows the card's two rows too; B31 and B38b below.)* At font scale 2.0 the labels grow with the text, and at the large text sizes (iPhone AX2, Android 200 %, iPhone AX5) the card stacks, as the Foundations-Type board's standing rule says: "Pickup" over the range, then "Arrives by" over the time, start-aligned, each label with its own value; the board draws the M23 card so, with nothing past the card's edge (the card 363 pt tall at AX2, 383 dp at Android 200 %, 610 pt at AX5; 368, 391 and 559 in S0-64's drawing); at AX5 the range itself may still break after the dash, "07:39 –" over "07:43" ((11)'s one-line point, S0-63); whether the end pair goes back to the end side there stays open and joins (11)'s open point (D4 or the build; index S0-65), and (11)'s expected result there follows that answer.
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.9, M23):** M23's sheet takes B27's form (one white slab with **Post my request** in the ActionBar below the sheet at every height; the chevron in the handle row; the peek fitted to its content, the summary line and the best match's driver row; half and full as in B27; the map buttons hidden at full). **Done when** also: (18) `map-01`'s M23 part, (7), also checks the ActionBar visible below the sheet at every height and the map buttons gone at full (05 §19.2). The TripCard checks above are unchanged.
- **Amended Sat 10 Oct 2026 (S0-68; 05 M22; 07 §5.2):** M22's trip step is the `RouteCard` ("From · pickup point" over "To · campus"; the swap gives "From · campus" over "To · drop-off point" and the time label "Leave {campus} at"), then the day chips, the time field and the weekly choice; a Maestro step in `find-03` taps the swap button and checks the labels flip.
- **Amended Mon 12 Oct 2026 (S0-84; 05 M11):** the `WhereToCard` at rest: a 56 dp "Where to?" pill (`elevation.level3`) → M22, up to three 52 dp recent-campus rows (from `get_my_recent_campuses()`) → M22 with the campus, a divider, an "Offer a ride" row (→ M08 the first time, else M16); one white slab attached above the tab bar (28 dp / 34 pt top corners; under the floating tab bar on iOS); the map framed so its attribution stays visible above the card.
- **Amended Mon 12 Oct 2026 (S0-85; 05 M11):** no recent-campus rows on the `WhereToCard`: the pill, a divider and the "Offer a ride" row; `get_my_recent_campuses()` feeds M22's Recent section only.
- **Amended Mon 12 Oct 2026 (S0-86; 05 M11):** `get_home().next_occurrence` renders on top of the `WhereToCard` as a `TripCard` in an outlined box (`outlineVariant`, 16 dp radius), with `showSeats={false}` when the viewer holds the booking; from T−60 the status line and a 48 dp tonal "Open trip day" → M36; a driver's occurrence shows "Leaves"/"Arrives by" and the passengers row; none → the card of S0-85.
- **Amended Mon 12 Oct 2026 (S0-87; 05 M11):** `get_home().attention` renders as one info `StatusStrip` (no bottom border) at the top of the `WhereToCard`, a single 48 dp button: one kind → its screen, several → a list sheet; hidden at zero; no More/Less (the expanded card is not built); `my_passenger_requests`, `impact` and saved searches are not read on Home.
- **Amended Mon 12 Oct 2026 (S0-88; 05 M11):** offline, the neutral `StatusStrip` (no bottom border) heads the `WhereToCard` above the cached next ride; loading renders the next ride's skeleton after 300 ms; "Map unavailable" over a plain background keeps the card working.
- **Amended Mon 12 Oct 2026 (S0-90; 05 M22):** M22 is a pushed full page: the campus step (search, Recent from `get_my_recent_campuses()`, X7 saved searches, All campuses with `short_name` and area) then, on the same route, the trip step; the weekly choice is one switch on the chosen day (a weekly request carries one weekday), no `WeekdayPicker` on M22.
- **Amended Mon 12 Oct 2026 (S0-92; 08 V-9):** seed `visibility.stops_before_acceptance = 'snapped'`; `search_trips` and the prospect view of `get_trip` return snapped stops (nearest curated place within 1 km, else the deterministic ~500 m grid point); pgTAP: a prospect never receives a stop's exact coordinates.
- **Amended Mon 12 Oct 2026 (S0-94; 05 M23):** the results list renders `TripCard` rows in outlined boxes with no `RouteSketch` and no ranking header; the map draws the selected route in navy and the others in grey; with no result the map shows only the pickup and the campus.
- **Amended Tue 13 Oct 2026 (S0-95; 08 V-9):** seed `visibility.stops_before_acceptance = 'area'`; `search_trips` and the prospect view of `get_trip` return per stop `{ centre, radius_m, count }` (centre shifted deterministically from the real point, radius 250 m shrinking to half the gap between close stops, floor 100 m, overlapping stops merged); pgTAP: a prospect never receives a real stop coordinate, the same query twice returns the same circles, and no circle is centred on its stop. *As built Sat 28 Nov 2026 (B30 part 1b, review rounds 1 and 2; waits for the student, doc item 19 (j)): an area is the grid cell of 0.00225° by 0.0027° (about 250 m) a stop falls in, one per cell and kind with its count, its centre the cell's centre moved 20–60 m by md5 of the cell (not seeded by the stop), its radius always 250 m, with no shrink and no merge by distance; the centre depends on the cell only, so it may by chance meet a rider's pin, which reveals nothing (08 V-9 as built); the pgTAP of `23-stop-view` checks the cell rule, so "no circle is centred on its stop" is not a guarantee.* *Amended Tue 8 Dec 2026 (the student's Q33 and its council; decisions log): superseded by 08 V-9 as amended: the cell is 0.0037° × 0.0045° in a busy town (at least 410 m a side) or 0.0074° × 0.0090° elsewhere, the centre lies 26 m outside the cell (never on a pin), and the radius is 500 m or 1,000 m; the meaning of "quiet", the towns and the size wait for the student.*
- **Amended Thu 15 Oct 2026 (S0-109; 05 M11):** How CoUSJ works' second step reads "Ask for a seat, or invite a passenger whose request matches your trip. Unanswered requests and invites expire on their own before departure."

#### B31 · Trip detail and the request sheet
**Phase** 2 · **Depends on** B30 · **Refs** 05 MOB-08; 03 §4 (requests); 04 C-3 (quote display) · security-critical
- **Goal:** a passenger opens a trip and requests a seat with an optional note.
- **Contents:** the trip detail for every role, the request sheet (note ≤ 200 characters; no expiry shown, S0-109, S0-160), the person card; `create_ride_request` (kind `request`) with idempotency, limits and expiry; `ride_requests` test-first.
- **Done when:** (1) the role-variant RNTL tests pass; (2) RU-EXP and RU-SEAT (note) pass; (3) the `ride_requests` matrix rows pass; (4) `find-01` extended to the request passes; (5) `map-01`'s M26 part passes (the driver row visible at peek; 05 MOB-08).
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.9, M26):** M26's sheet takes B27's form (one white slab with the viewer's primary action in the ActionBar below the sheet at every height; the chevron in the handle row; half and full as in B27; the map buttons hidden at full). The peek of a passenger (prospect or booked) on a to-campus trip opens with the TripCard's first line (B30's S0-65 bullet): the labels "Pickup" and "Arrives by" over "07:39 – 07:43" and "07:55" on one baseline, no longer "07:39 – 07:43 pickup · by 07:55"; it fits its content and ends under the driver row (152 on both phones; a booked passenger's peek grows by the ride status line). The driver's line ("Leaves 07:25 · at CST by 07:55") and the from-campus line ("Leaves CST 17:30") stay as 05 writes them; their form is open. **Done when** also: (6) the role-variant RNTL tests, (1), expect, for a to-campus passenger at peek, the four texts "Pickup", "07:39 – 07:43" (with B30's thin spaces), "Arrives by" and "07:55", and no "pickup" after the range and no "by 07:55" on that row (the screen-reader sentence is unchanged, 05 M26 A11y); (7) `map-01`'s M26 part, (5), also checks the ActionBar visible below the sheet at every height, the expand button in the handle row and the map buttons gone at full (05 §19.2); (8) screenshots of M26 at the three heights, on Android and in the iOS simulator, match the S3-MapSheet board (the peek 152, ending under the driver row; the half's top at 400 and 426; the full's top at 120 and 150). **Open:** M26's button label ("Request a seat" in 05, "Request seat" on the S0-60 board and in 07 §5.1's example); where M26's date and campus and its banners go without a top bar (05 M26).
- **Amended Sat 10 Oct 2026 (S0-67; 05 M26; 07 §5.9):** M26 shows no banner: while the trip has a state, the sheet's first rows are the trip's date and campus and an `info` `StatusStrip`; a driver's change reads "Departure moved: 07:15 → 07:25" over "Keep your seat or cancel for free", and the whole strip opens M32; the peek grows by 92 while a state shows.
- **Amended Tue 13 Oct 2026 (S0-95; 05 M26, M27; 07 `StopArea`):** M26 draws prospects' other stops as `StopArea` (to scale, badge-only when smaller than the badge); M27 is a `BottomSheetModal` over M26 (pickup, note, "Request a seat"; no expiry line, S0-109, S0-160), not a route; after sending, the pending strip and Withdraw request.
- **Amended Thu 15 Oct 2026 (S0-110; 05 M26):** the requested state's strip reads "Request pending" (no `expires_at`).

#### B32 · Passenger pins and invites
**Phase** 2 · **Depends on** B31 · **Refs** 04 C-2; 05 MOB-07, MOB-09 (invites); 08 §9.1–§9.2 · security-critical
- **Goal:** passengers post request pins; drivers see matching pins and invite.
- **Contents:** `passenger_requests`; `search_passenger_requests` and the one-trip × up-to-10-pins `trip-quote` `refine` (04 §2.6); invites (`ride_requests` kind `invite`); the pin hint; the invite limits and the decline cool-down (08 §9.2).
- **Done when:** (1) 04 §2.10's driver-side cases and 03 T-CAMP-5 and T-CAMP-6 pass (a pin is for one campus and direction; its distance is measured to that campus); (2) `find-02` passes, and `find-03`'s pin part (a CST request pin is never offered to the CSM driver on M28); (3) the invite PT-BIZ cases pass; (4) `map-01`'s M28 part passes (05 MOB-09); (5) 03 T-ONB-1's `search_passenger_requests` part passes (no role, badge or faculty field); (6) the pin visibility rows pass (08 §6.3).
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.9, M28):** M28's sheet takes B27's form (one white slab with **Invite** in the ActionBar below the sheet at every height; the chevron in the handle row; the peek fitted to its content, the summary line and the best match's passenger row; half and full as in B27; the map buttons hidden at full). **Done when** also: (7) `map-01`'s M28 part, (4), also checks the ActionBar visible below the sheet at every height and the map buttons gone at full (05 §19.2).
- **Amended Tue 13 Oct 2026 (S0-96; 05 M24, M25; 08 V-3):** `search_passenger_requests` returns `{ centre, radius_m, count }` areas (the V-9 `area` rule) with the name and `verified`, never `pickup_point`; the exact point is released to the inviting driver on acceptance; M24 is a `BottomSheetModal` over M23 with the trip summary, the optional note and Post my request only; pgTAP: a driver never receives an unaccepted pin's coordinates.
- **Amended Tue 13 Oct 2026 (S0-97; 05 M25):** M25 renders the request pill ("Waiting for invites · until …"), the two-end trip with a dotted connector, `TripCard`-style invite rows with Review (→ M29), and Remove my request as a destructive text button in the bar (confirm first).
- **Amended Tue 13 Oct 2026 (S0-99; 05 M24, M25):** M25 and its route `ride-request/[id]` are not built; after `create_passenger_request` the app shows the snackbar "Request posted" and stays on M23.
- **Amended Thu 15 Oct 2026 (S0-104; 05 M28):** the bar's "Invite {{name}}" calls `create_invite` at once with an empty note (`ack_late_risk` false); when the row's `breaks_promise` is true, a confirmation sheet ("Invite anyway?") comes first and sends with `ack_late_risk` true; the row then shows "Invited" and the snackbar "Invite sent to {{name}}" is anchored above the sheet.
- **Amended Thu 15 Oct 2026 (S0-109; 05 M28):** a late risk on an M28 row is a red text line with `clock-alert-outline`, no pill.

#### B33 · Requests and invites: accept, decline, stops and warnings
**Phase** 2 · **Depends on** B32 · **Refs** 04 C-3; 03 §3.4, §1.8, §5, DL-13; 05 MOB-09 · security-critical
- **Goal:** the other side accepts or declines; on acceptance the pin becomes a stop and the route and ETAs recompute; a broken promise warns the driver, who decides.
- **Contents:** accept and decline with row locks in 03 §1.8's order; `bookings`; insertion quotes and `p_ack_late_risk`; the automatic withdrawal of the passenger's other pending requests; the expiry job; stale invites (DL-13); the requests screens; notifications for every outcome.
- **Done when:** (1) 20 parallel accepts on the last seat give exactly one success (PT-BIZ-01); (2) `req-01` and `req-02` pass; (3) the stop appears with recomputed ETAs; (4) the `bookings` matrix rows pass; (5) the session is recorded.
- **Amended Sat 10 Oct 2026 (S0-69; 05 M13):** M13 has no segments: "To answer", "Sent" and "History" (7 days) are sections of one list, each with its own empty line; the states use the S0-69 `StatusChip` look.
- **Amended Mon 12 Oct 2026 (S0-87; 05 M13):** the Sent section also lists the member's active passenger request pins with their expiry (→ M25).
- **Amended Tue 13 Oct 2026 (S0-99; 05 M13):** the Sent section renders each active passenger request as a card (the trip, "Waiting for invites · until …") with a destructive text button "Remove my request" (`cancel_passenger_request`, confirm first); no navigation from the card.
- **Amended Thu 15 Oct 2026 (S0-107; 05 M13):** each To answer row navigates to M29 (no inline actions); when `breaks_promise`, the card ends in a full-width amber footer ("{{n}} min after your {{promise}}"); Sent cards: the passenger request (Remove my request, `cancel_passenger_request`, confirm first) and sent requests (Withdraw, `withdraw_ride_request`).
- **Amended Thu 15 Oct 2026 (S0-108; 05 M29):** M29's bar holds Decline (outlined, `decline_ride_request`, no reason) and Accept (filled, `accept_ride_request`); with `breaks_promise`, Accept opens the "Accept anyway?" sheet and sends `ack_late_risk` true; the map draws the preview route dashed (`preview.new_route`) over the current one.
- **Amended Thu 15 Oct 2026 (S0-109; 05 M13, M29):** no `expires_at` is rendered on To answer cards, Sent pills or M29 (the server still expires them); a late risk is a red text line with `clock-alert-outline` (no footer strip).

#### B34 · Reminders and the notification catalogue
**Phase** 2 · **Depends on** B33 · **Refs** 03 §3.20, §6; 05 (Android channels)
- **Goal:** every trip event notifies with a generic lock-screen text, and reminders fire at T−60 and T−15.
- **Contents:** `trip-tick`, with, only if Azure hosts staging, `job_catch_up_daily` (03 §6 missed daily runs, for option (b)'s night-off staging host; verifier fix, 28 Sep 2026; hosting order of 28 Sep: built here only when staging is on (b) at B34, else as a sub-step before any later move to (b)); the Core rows of 03 §3.20's catalogue; quiet hours; the Android channels.
- **Done when:** (1) the reminder times pass with `p_now`; (2) every catalogue event has a template and a generic lock-screen key (unit test); (3) a lock-screen screenshot shows no name and no place, only the trip's day and time and, for a message, whose side it is (the student, 24 Dec 2026); (4) only if Azure (with `job_catch_up_daily`), T-JOB-3 passes.

#### B35 · One-to-one chat
**Phase** 2 · **Depends on** B34 · **Refs** 03 §3.15; 02 (`conversations`, `messages`); 05 MOB-11; 08 §9.3–§9.4 · security-critical
- **Goal:** driver ↔ passenger chat that opens on acceptance, with quick replies and no photos, read-only 24 h after the trip and deleted after 30 days unless under report.
- **Contents:** `conversations`, `messages`; the `conversation:` topic policy; `send_message` (limits, idempotent `client_msg_id`); quick replies; the read-only and purge jobs; the community-rules filter (08 §9.4); the chats and thread screens.
- **Done when:** (1) the Realtime tests pass (a non-member gets 0; access ends after a cancellation); (2) RU-CHAT passes; (3) script payloads render inert (PT-XSS); (4) `chat-01` and `chat-02` pass.

#### B36 · My trips, edits and cancellations
**Phase** 2 · **Depends on** B35 · **Refs** 05 MOB-10; 03 §3.5, DL-2, DL-3; 04 C-5 · security-critical
- **Goal:** drivers and passengers see and manage their trips; every edit notifies and allows a free cancel; late cancellations are recorded.
- **Contents:** My trips; series views; edit and cancel for a driver (a reason under 12 h, shown to the passengers) and for a passenger (late under 2 h, recorded; the money comes in X6); the free cancel after an edit (DL-3); the removal refresh that never moves a pickup earlier (04 C-5, DL-2); `reliability_events` recorded.
- **Done when:** (1) RU-PCX and RU-DCX pass; (2) `trips-01`, `trips-02` and `trips-03` pass; (3) the pickup-never-earlier test passes (04 C-5); (4) the matrix rows pass; (5) 03 T-CAMP-10's trip and person-level parts pass (`update_trip` with a campus or direction in the patch → `invalid_input`; a confirmed CST booking blocks a CSM request for the same direction and date, `booking_conflict`; of two pending requests to CST and CSM for the same direction and date, accepting one withdraws the other).
- **Amended Sat 10 Oct 2026 (S0-67; 05 M31; 07 §5.9, §5.10; 03 §2):** the passenger's cancel (M31) is a `ConfirmSheet`: the TEST MODE strip under X6, "Cancel your seat?", the trip, the late cancellation strip on a late cancel ("Departure is less than 2 hours away, so a late cancellation fee of $0.80 (test) applies. Karim Haddad will be notified."; without X6 "Departure is less than 2 hours away, so this counts as a late cancellation. Karim Haddad will be notified."), **Cancel my seat** over **Keep my seat**; the amount is the server's `fee_minor`; `trips-02` checks "$0.80 (test)" on a $1.65 share (`floor_to_5`), not $0.83; the snackbar "Seat cancelled. Karim Haddad was notified." has no Undo.
- **Amended Sat 10 Oct 2026 (S0-69; 05 M12; 07 §5.5):** M12 is one list (the chips All · Driving · Riding, "Upcoming" by day, then "Past", loading as you scroll) of `TripRow`s; no segmented Upcoming / Past and no `TripCard` there.
- **Amended Thu 15 Oct 2026 (S0-106; 05 M12):** M12 renders one list of days (no Repeating section, no My ride requests section); a card whose occurrence belongs to a `trip_series` or `series_bookings` row adds the muted "Every {{weekday}}" line with the `repeat` icon.
- **Amended Thu 15 Oct 2026 (S0-110; 05 M26):** M26 for the driver and a booked passenger: the people rows (→ M35), then Edit trip (driver) and Cancel trip / Cancel my seat (red, confirm) as rows at the sheet's foot; no Repeating trip / Weekly seat row; the bar holds Find passengers (driver) or Message {{driver}} (passenger).
- **Amended Thu 15 Oct 2026 (S0-111; 05 M30–M32):** M30 starts with the scope segmented control on a series occurrence (`update_trip` occurrence / `series_future`); M31's sheet carries the scope radios (`cancel_trip` / `cancel_booking` with `occurrence` or `series_future` / `weekly`); M32 is a sheet over M26 (`acknowledge_trip_change` / M31 with free terms).

#### B37 · Weekly bookings ("every Monday")
**Phase** 2 · **Depends on** B36 · **Refs** 03 DL-8, DL-14, §3.6 · security-critical
- **Goal:** a standing weekly seat renews each week until either side stops it.
- **Contents:** `series_bookings`; renewal inside materialisation (DL-8); one weekday per standing booking (DL-14); stopping by either side; the notifications.
- **Done when:** (1) the renewal, stop, holiday-skip and full-seat cases pass (pgTAP); (2) a Maestro path requests "every Monday" and sees next week's booking after a scripted materialisation; (3) 03 T-CAMP-10's series part passes (`update_trip_series` with a campus or direction in the patch → `invalid_input`).
  - *As built (Sun 27 Dec 2026): two flows, not one path. `find/weekly-request` requests and accepts (not in `core`, never run); `find/weekly-next-week` inserts the weekly seat as a row, runs the job a week ahead and reads next week's ride. pgTAP proves each half apart (84: the accept makes the seat; 87: an inserted seat renews); no test joins them. Neither flow has run on a device or an emulator yet.*
- **Amended Thu 15 Oct 2026 (S0-106; 05 M12):** weekly seats are not listed apart on M12; their next occurrence carries the "Every {{weekday}}" line, and M34 opens from the trip page.
- **Amended Thu 15 Oct 2026 (S0-111; 05 M33, M34):** the M33 and M34 screens are not built; `end_series_booking` and `skip_series_date` are reached from M31's scope choice; the series RPCs are unchanged.

#### B38 · Trip day: Navigate, no-shows, arrival taps and contests (recorded, no money)
**Phase** 2 · **Depends on** B37 · **Refs** 05 MOB-12; 04 C-4 (spike S-NAV-1); 03 §3.9–§3.12, DL-1, DL-5; 03 DL-19, 02 §5.5, §12.1 (the Verified milestone, index S0-38) · security-critical
- **Goal:** the trip-day screen with Navigate, « I'm here », « Absent », "driver didn't come", « Arrived » and « I've arrived », and 24-hour contests, all recorded.
- **Contents:** the trip-day screen and the Navigate chooser with its URL builders (04 §4.4); « Absent » from pickup + 5 min (DL-1; « I'm here » is offered first and recorded, not required); the driver no-show report; the arrival taps; `auto-close`; `disputes` and contests; reliability events; the Verified milestone (03 DL-19, 02 §5.5, index S0-38): the transitions that complete a booking (BK-6: the arrival taps, the passenger's « I've arrived », `auto-close`) and a trip (TR-8: `job_complete_trips`) set `profiles.verified_at` once, through 02 §5.5's `private.mark_verified` (shipped here), for the passenger of a completed booking and for the driver of a completed trip with at least one `completed` booking; nothing ever clears it. The demo seed gains 02 §14.4's past completed trips and bookings and calls `private.mark_verified` for each qualifying completion, oldest first (02 §14.3), so `find-01`'s Verified check has its data.
- **Done when:** (1) RU-ABS and RU-CON pass; (2) `day-01`, `day-02`, `arr-01` and `arr-02` pass; (3) 04 §4.4.3's URL cases pass; (4) PT-PEN-01…03 pass; (5) `map-01` passes on all five map screens (M17, M23, M26, M28, M36; the driver row at peek on M36; 05 MOB-12); (6) 03's T-VER-1…4, T-VER-9, T-VER-10 and T-VER-5's no-show and late-cancel parts (§8.10, as 03 schedules them) pass on 02 §12.1's fixtures (pgTAP, index S0-38: Karim Haddad, Maya Khoury and Léa Azar verified, Léa keeping it after the confirmed no-show RE1; members with no completed trip, Jad Tannous among them, not verified; the first completed ride and the first drive with a completed booking each earn it; a drive whose passengers were all no-shows earns nothing; a second completion leaves `verified_at` unchanged; a no-show and a late cancellation leave it; member reads carry only the boolean, with the same keys whether it is true or false, never the date); (7) `find-01` extended with its Verified check passes on the demo seed (05 §19.2: Karim Haddad's row shows the check icon after his name, accessible name "Verified", and his person card "✓ Verified" with its line; a generated driver with no completed drive shows nothing, no "New" tag).
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.9, M36):** M36's sheet takes B27's form (one white slab with the current trip-day action in the ActionBar below the sheet at every height; the chevron in the handle row; the peek fitted to its content; half and full as in B27; the map buttons hidden at full). Before the pickup, the passenger's to-campus peek opens with the TripCard's first line, as on M26 (B31); its live range is B38b's. After the pickup (only "by 07:55" stays, 05 M36), the from-campus line and the driver's line stay as 05 writes them; their form is open, to draw with Trip day. **Done when** also: (8) `map-01` on all five map screens, (5), also checks the ActionBar visible below the sheet at every height, the expand button in the handle row and the map buttons gone at full (05 §19.2).
- **Amended Fri 16 Oct 2026 (S0-113; 05 M36):** the driver's peek renders only the next stop (`signal_at_pickup`, then Absent from pickup + 5 min); `mark_boarded` has no driver button; X5's Emergency is a map pill at the top end (→ M50) for driver and booked passengers from T−60 to the wrap-up.
- **Amended Fri 16 Oct 2026 (S0-114; 05 M37):** the nav-app preference is stored per device at the first choice (no "Remember my choice" checkbox); later Navigate taps call the remembered builder directly; Settings (section 11) changes it.
- **Amended Fri 16 Oct 2026 (S0-115; 05 M39):** the Absent and Driver-didn't-come sheets: the title and one line ("{{name}} can contest within 24 h."; the passenger's adds "You're refunded in full." with X6), a red confirm button and Cancel.
- **Amended Fri 16 Oct 2026 (S0-116; 05 M40, M41):** the wrap-up and the contest are sheets over M36/M26 (no `wrap-up.tsx` or `contest/new.tsx` routes); `get_trip_wrap_up` feeds the sheet and the finished trip page.

#### B38a · Live sessions and sharing (added Thu 8 Oct 2026, S0-58; was B62)
**Phase** 2 · **Depends on** B38 · **Refs** 04 §5, L-1; 08 §8, §20.8, §23 P2 live; 02 `live_sessions` (Core-DB-5); 03 §3.16; 05 M38, the live states of M36, §10.4; 01 §2 · security-critical
- **Goal:** the driver's position reaches the trip's booked passengers live, from the driver's Start trip until the trip ends, and is never stored.
- **Contents:** `live_sessions` (metadata only, in the core migration group Core-DB-5); the `live_location` consent (`live_location@v2`) as a condition of publishing any trip in both directions, M38 inside the publish flow (no from-campus toggle; withdrawing it in the privacy centre blocks future publishes, and a published trip not yet started asks again at Start trip), with `publish_trip` re-created (`create or replace`) with the `live_consent_required` check (B28 ships without it; the check reads only `consents` through `private.has_consent`, both there since B12, so this is a deferred rule, not a §10.1 forward reference; `BUILD-STEPS.md` B28); no Stop or Pause button during a trip; the private `live:` topic policies; `start_live_session`, the stop rules and `job_stop_expired_live_sessions` in `trip-tick` (the cap ends with "Sharing ended (time limit)"); the driver's foreground-service task (research 09 §1.4: `distanceInterval: 0`, never a partial re-register, traps F23–F25); client Broadcast positions that are never stored; the start-zone mask; the passenger's moving car; the status line ("Ride hasn't started yet" from T−60 until the driver taps Start trip, then "On the way · live"), and the trip that runs without sharing ("Live location not shared for this trip", "Last position 3 min ago"; no penalty); the code-path guard (§2.6) covers this module too: it uses only `startLocationUpdatesAsync` with When-In-Use and the foreground service, never a background-permission or geofencing call (08 §8.1 L-2); `features.live_location` as the core kill switch, ON from here.
- **Done when:** (1) T-LIVE-SCHEMA and T-GEO-1 pass (no coordinate column anywhere); (2) PT-LIVE-01…06 pass; (3) the log-grep finds no coordinate; (4) `day-03` (was `e2-01`) passes on Android, and an iOS video with simulated location exists; (5) a publish without a current `live_location` consent is refused with `live_consent_required`, in both directions and after a withdrawal (pgTAP; 03 T-START-2); (6) 03's T-START-1 and T-START-2 pass (pgTAP, 03 §8.5); (7) the status-line RNTL tests pass; (8) the session is recorded. G-C (B48) re-runs these.
- **Amended Tue 13 Oct 2026 (S0-103; 05 M38):** M38 is a sheet ("Live location while you drive", 08's text verbatim in a scrolling outlined box, Share my location / Not now), over M20 at the first Publish and at Start trip after a withdrawal or a new version.

#### B38b · Live ETAs and the pickup range (added Thu 8 Oct 2026, S0-58; was B63)
**Phase** 2 · **Depends on** B38a · **Refs** 04 §5.4, §5.6, L-2; 05 M11, M23, M26, M36; 07 §5.5 (TripCard)
- **Goal:** the passenger sees the pickup as a 4-minute range, planned from the route before Start trip and live after it, next to the driver's fixed promise.
- **Contents:** `eta-live` and the observed pace; payload v2 with every remaining stop's ETA (`eta.stops`, at most 4); the ETA source shown; the pickup range (centre = max(pickup ETA, promised pickup), ± 2 min, rounded to whole minutes) on the passenger's to-campus TripCard (M23's results, M11's next ride), M26 and the M36 peek line, with no "≈"; "by 07:55" always the driver's fixed promise (`latest_arrival_at`); "Running late · at CST about 08:01" when the live arrival estimate passes it; the offline countdown.
- **Done when:** (1) the range cases pass in Vitest, 03's T-START-3 golden cases included (the range never starts more than 2 min before the promised pickup; whole minutes); (2) the live ETA shows its source; (3) the TripCard, M26 and M36 show the live range, and "Running late" once a simulated slow car passes the promise (RNTL); (4) the offline countdown works in airplane mode (Maestro).
- **Amended Fri 9 Oct 2026 (S0-63):** (3)'s live range keeps a thin space on each side of the dash, "07:39 – 07:43", and stays on one line as it updates (B30's checks).
- **Amended Sat 10 Oct 2026 (S0-64):** on the TripCard the fixed promise reads "07:55" under the small label "Arrives by" (B30), not "by 07:55"; the Contents' "by 07:55" stays for M26 and the M36 peek line (Step 0 section 3 sub-section B, the map sheet); (3)'s checks are unchanged.
- **Amended Sat 10 Oct 2026 (S0-65):** on the TripCard the live range shows under the small label "Pickup", without the word "pickup" after it (B30); the M26 and M36 peek line keeps "07:39 – 07:43 pickup · by 07:55" (Step 0 section 3 sub-section B, the map sheet); (3)'s checks are unchanged.
- **Amended Sat 10 Oct 2026 (S0-66; 05 §4.9, M26, M36):** the map sheet is drawn (Step 0 section 3 sub-section B): on M26 and on the M36 peek before the pickup, the passenger's to-campus range shows as on the TripCard, under the small label "Pickup", with the promise's time "07:55" under "Arrives by" on the same baseline; this replaces, for these two screens, the "keeps" of the S0-64 and S0-65 bullets above. The Contents' "by 07:55" still names the driver's fixed promise (`latest_arrival_at`); it stays written so on M36 after the pickup and in the driver's line, whose form is open (05's S0-66 note). **Done when** also: (3)'s RNTL check of M26 and M36 expects, at the peek, the label "Pickup" over the live range (with its thin spaces) and the label "Arrives by" over "07:55", with no "pickup" after the range and no "by 07:55" on that row; the live range stays on one line wherever it fits (S0-63, B30's checks).

#### B38c · Arrival detection and late-arrival marks (added Thu 8 Oct 2026, S0-58; was B65)
**Phase** 2 · **Depends on** B38a · **Refs** 04 §6, A-1, D4-11, D4-12; 03 DL-12, §3.9–§3.10; 08 §12.3; research 12 · security-critical
- **Goal:** the arrival at the trip's campus is detected live on the driver's phone, and a late arrival against the driver's promise is marked, without money (the refunds come with X6, B85).
- **Contents:** the on-device detector inside the live task (04 D4-11: campus polygon + 50 m or a 300 m circle, accuracy ≤ 50 m, a 60 s dwell or 3 fixes over 30 s, `dwell_s` in the evidence); `report_arrival` with `p_source = 'geofence'` and the evidence CHECK (buckets only); `resolve_arrival`; `trips.late_status`, `late_by_s` and `bookings.late_by_s` (Core-DB-5); the late bands (≤ 300 s / 301–900 s / > 900 s); `reliability_kind` and `dispute_subject` `late_arrival`; `late_arrival.marked`; the driver's contest within 24 h; `departed` events; `campuses.geofence` for every active campus, or 04's 300 m circle where it is null (OQ-EB-16). No late-start penalty: only the arrival promise counts.
- **Done when:** (1) RU-LATE's bands and mark, and 03 T-CAMP-8, pass (lateness is measured only at the trip's campus); (2) PT-ARR-01…03 pass (a coordinate in the evidence is refused); (3) `day-04` (the geofence arrival with simulated location, setting the pickup first, trap F33; was `e2-02`) and `day-05` (was `e2-03`) pass; (4) 03's T-VER-5 `late_arrival` part passes: a late-arrival mark leaves the Verified mark unchanged (pgTAP: `profiles.verified_at` as it was; index S0-38); (5) 03's T-LATE-1…6 pass (pgTAP, 03 §8.5; T-LATE-1…4 are RU-LATE's band boundaries, T-LATE-5 the 15-min geofence-over-tap replacement, T-LATE-6 `not_measured`).

#### B39 · Report and block
**Phase** 2 · **Depends on** B38c (B38 until Thu 8 Oct 2026, S0-58) · **Refs** 02 DM-7; 03 DL-9; 08 §6.6, §13.2; 05 MOB-13 (report and block) · security-critical
- **Goal:** members report a profile, trip or message and block a member, who then never sees them anywhere.
- **Contents:** `reports` (the `blocks` table exists since B11), the frozen report evidence (08); `block_user`, `unblock_user`, `list_blocked_users`; `block_user`, which ends shared future bookings as system cancellations (DL-9); the report and block screens; the support contact.
- **Done when:** (1) a blocked member sees nothing of the blocker in search, pins, trips or chat (matrix and integration); (2) the report evidence is immutable; (3) `safe-01` passes.

#### B40 · Console: reports and moderation
**Phase** 2 · **Depends on** B39 · **Refs** 06 CON-4, §9.3; 03 DL-10; 08 §6.7; 02 §5.5, §12.1–§12.3 (the Verified mark) · security-critical
- **Goal:** moderators handle reports: warn → suspend 7 or 30 days → ban (admin only), always with a reason and an audit record.
- **Contents:** the report queue, the evidence view, the sanctions and their effects, staff notifications; no Verified code (index S0-38: sanctions never touch the mark; S0-35's `private.verified_state` and full `private.is_verified`, planned here, are withdrawn, §10.1).
- **Done when:** (1) per staff RPC: a reason is required, one audit row is written, a self-action is refused (pgTAP); (2) Playwright + axe; (3) moderators never read live messages (PT-MOD); (4) 03's T-VER-6, except its rating part (B75), passes on 02 §12.1's fixtures (pgTAP, 03 §8.10, index S0-38: a report against the member, a block, a warn, a suspension, a ban, a lift, a content removal and a security cancellation each leave `profiles.verified_at` unchanged; Tarek Daher, U-SUS, keeps the mark through the suspension MA1); T-VER-1…4, T-VER-9, T-VER-10 and `find-01`'s Verified check ran in B38.

#### B41 · Console: users and staff
**Phase** 2 · **Depends on** B40 · **Refs** 06 CON-5, §9.5–§9.6 · security-critical
- **Contents:** the users and staff pages (the member detail's staff-only Verified block: whether the member shows the mark and, if so, the date it was earned, from `profiles.verified_at`, as 06's staff-only DTO key `verified_on`; index S0-35, S0-38, 06 §9.5), the bootstrap script.
- **Done when:** (1) role changes are audited and need step-up (pgTAP); (2) Playwright + axe; (3) the date the Verified mark was earned is in the staff DTO only, never in a member read (pgTAP).

#### B42 · Console: contests
**Phase** 2 · **Depends on** B41 · **Refs** 06 CON-6, §9.4 · security-critical
- **Contents:** the Core contest kinds from B38; a resolution to `completed` (03 BK-14) sets `profiles.verified_at` through 02 §5.5's `private.mark_verified` when it is the member's first completed ride (index S0-38).
- **Done when:** (1) a contest opened in the app appears and is resolved with a reason (pgTAP + Playwright); (2) 03's T-VER-2 BK-14 part, T-VER-5's dispute part and T-VER-8 pass (pgTAP, 03 §8.10): a no-show contest resolved to `completed` for a member with no earlier completed trip earns the Verified mark, a resolution to `no_show` or `cancelled_by_system` leaves an earned mark as it was, and only the functions that perform BK-6, BK-14 and TR-8 call `private.mark_verified`.

#### B43 · Privacy centre: consents, export, deletion and retention
**Phase** 2 · **Depends on** B42 · **Refs** 08 §20.7–§20.11; 05 MOB-13 (privacy centre) · security-critical
- **Goal:** members see and withdraw consents, export their data, and delete their account once nothing is pending ("settle first, then delete").
- **Contents:** the privacy-centre screens; `get_deletion_blockers`; `export-my-data`; `delete-my-account`; pseudonymisation of the records that must be kept; the retention jobs; the privacy notice v1 (English); consent withdrawal, location included (since S0-58 the `live_location` switch too, which blocks publishing, 08 §20.9); the static `www` pages (privacy notice, charter, and `/delete-account`, the Google Play web deletion resource with the support address, 08 §20.11; critic pass).
- **Done when:** (1) PT-PRIV-01…05 pass; (2) `priv-02` and `priv-03` pass; (3) T-RET-* pass with `p_now`; (4) deletion is complete (database, Storage, push tokens); (5) 03's T-VER-7 passes: the pseudonymisation and retention jobs leave `profiles.verified_at` as it was, so the Verified mark survives them, and account deletion removes it with the profile (pgTAP with `p_now`; index S0-38: the mark is stored once and nothing lapses; S0-35's T-VER-9 lapse case is withdrawn).

#### B44 · Console: campuses, places and calendar
**Phase** 2 · **Depends on** B43 · **Refs** 06 CON-7, §9.7–§9.8, AC-19; 02 §6.2, DQ-7, DQ-9
- **Contents (campus update of 2 Oct 2026, index S0-30):** C07 manages every campus row, several active at once: open or close a campus, its short name, aliases, sort order, reference point and geofence, and its gates as `places` of kind `campus_gate` once USJ names them (OQ-EB-35); C08 holidays for every campus (`campus_id` null) or for one campus.
- **Done when:** (1) campus, place and holiday edits are audited and change the app's behaviour (pgTAP + Playwright); (2) closing a campus is refused with `campus_in_use` while a trip, series or open pin is still scheduled to or from it, and closing the last active campus with `last_active_campus` (the one rule: 06 §9.7, AC-19 = 02 DQ-7; a temporary stop is a `closure` row of the calendar); once closed, it leaves the "Where to?" list and search and refuses new trips and pins (`not_found`); opening it again needs no code (03 T-CAMP-2); (3) a campus-only holiday skips only that campus's series and a `campus_id` null holiday skips every campus (RU-HOL, 03 T-CAMP-3 and T-CAMP-4).

#### B45 · Console: rules and app settings
**Phase** 2 · **Depends on** B44 · **Refs** 06 CON-8 (with CON-X2's live parts since S0-58), §9.9–§9.10, §11 · security-critical
- **Contents:** the Core rule groups, the feature flags, `admin_update_settings`, the shared bounds fixtures (06 §11); since S0-58 (Thu 8 Oct 2026; from B66): the live-location switch (the kill switch `features.live_location`, C10), the late-arrival contests (C04), the campus geofence (C07), the arrival rule groups (C09; were X2's) and the demo timing profile.
- **Done when:** (1) a changed rule changes the behaviour it controls (the golden "changed setting" cases); (2) the bounds fixtures pass in Vitest and pgTAP; (3) Playwright + axe; (4) no member coordinate is shown (06 R-8; from B66); (5) 03's T-LATE-7 mark part passes: an upheld `late_arrival` contest voids the mark (pgTAP; its share part with X6, B85).

#### B46 · Console: overview
**Phase** 2 · **Depends on** B45 · **Refs** 06 CON-9, §9.2
- **Done when:** the Core tiles show the right counts on the seed (Playwright).

#### B47 · Core hardening: limits, deep links, offline, multi-campus
**Phase** 2 · **Depends on** B46 · **Refs** 08 §14; 05 §9, §12; 03 §8.9 (T-CAMP-*); PLAN AU-2
- **Goal:** close the cross-cutting core items before the gate.
- **Contents:** 08 §14's limits, consolidated and tested (they count per person, whatever the campus, 03 DL-18); deep-link fuzzing (`link-01`); the offline banner and the chat queue (`off-01`); **multi-campus hardening** (campus update of 2 Oct 2026; it replaces the second-campus proof, now that every campus is active, so the `campus.multi_enabled` setting, the `single_campus_v1` error and 06 AC-14 are gone): 03 T-CAMP-1…7, T-CAMP-9 and T-CAMP-10 green with several campuses active at once (T-CAMP-8, the geofence part, lands in B38c; it was X2's B65 until S0-58), including the three Rue de Damas campuses about 300 m apart; the campus sweep (`find-01` once per active campus, §4.5); the per-campus snapshot routes (§4.7); EXPLAIN evidence that search stays on the `(campus_id, direction, departure_at)` index with every campus seeded; the in-app event texts naming the campus while the lock-screen text never does (T-CAMP-9); `a11y-01` and `a11y-02`.
- **Done when:** PT-RATE, `link-01`, `off-01`, T-CAMP-1…7, T-CAMP-9 and T-CAMP-10, RU-CAMP, the campus sweep, `a11y-01` and `a11y-02` pass.

#### B48 · Core complete (G-C)
**Phase** 2 · **Depends on** B47
- **Checks:** (1) all six brief functions end to end on Android and in the iOS evidence set: SSO, publish/edit/cancel (repeating included), search, requests, chat, notifications; (2) both pin types, stops with detour, ETA and the promise warning, the map with Navigate, for trips to and from several campuses (the campus sweep green, B47; campus update of 2 Oct 2026); (3) report, block and moderation; location consent and the privacy centre; cancellations and no-shows recorded; live location from Start trip to arrival (`day-03` on Android, the iOS simulator video), the pickup range, arrival detection and late-arrival marks (`day-04`, `day-05`) (S0-58); (4) the store items: report, block, filter, contact, in-app deletion (research 07 B.1 #13); (5) every Core flow of 05 §19.2 green; the matrix at 100 %; (6) the RCM's brief rows (F-, S-, C-) show evidence; (7) the live gate items, from B67 since S0-58: T-GEO-1, T-LIVE-SCHEMA, PT-LIVE-01…06, PT-ARR-01…03, the live log-grep (PT-LOG-01 with live location), `features.live_location` ON in staging (the core privacy kill switch, ON from B38a), and the Google Play foreground-service and precise-location declaration drafts (08 §21, §23 P2 live).
- **Evidence:** `docs/gates/G-C.md`; tag `v0.2.0`. AT-1 (the real Microsoft sign-in) is inserted here by default.

### 10.7 Phase 3: the core quality gate (B49–B55)

No extra starts before B55 answers yes (APP-CONCEPT §5 Phase 3).

#### B49 · Core E2E suite, stable
**Phase** 3 · **Depends on** B48 (and AT-1 if inserted) · **Refs** 05 MOB-14, §16, §19.2
- **Goal:** the whole Core suite is green and stable on Android and filmed on iOS.
- **Contents:** the Core suite nightly on API 34 and 36; the iOS evidence set on the lane; `a11y-01` and `a11y-02` on the T-std profiles; the performance baseline of 05 §16 (JS bundle, download size, start-up); flakiness fixed.
- **Done when:** (1) three consecutive green nightly runs; (2) iOS videos of the evidence set with their SHAs; (3) the performance numbers recorded; (4) zero quarantined flows.

#### B50 · Security scans and the attack script (core)
**Phase** 3 · **Depends on** B49 · **Refs** 08 §23 P3, §25.4 · security-critical
- **Goal:** the core build passes 08's Phase 3 security list.
- **Contents:** ZAP baseline and API scan (the weekly `zap` job turned on); MobSF on the APK; testssl; `security:all` v1 with every custom rule proven by its fixture; the pentest subset AUTH, SESS, BOLA, BOPLA, BFLA, RT, VIS, RATE, INJ, XSS, PRIV, MOB, LOG, DL, ERR, LIVE and ARR (LIVE and ARR since S0-58); `security/demo-attacks.sh` (core attempts, now with the foreign live topic and the arrival event with a coordinate); the known-issues register.
- **Done when:** 0 open High; every Medium fixed or accepted with a reason in the register; the reports pack in `security/reports/<date>/`.

#### B50a · WAF compatibility lane (added Wed 7 Oct 2026, ADD-SEC)
**Phase** 3 · **Depends on** B50 · **Refs** 01 §7.4, ARCH-16, AC-ARCH-18; 08 §16.6, §19.1, §24 (Annexes I and J), §25.4 PT-WAF; this section's §5.4 `waf-lane` and §9.2 DG chapter 14 · security-critical
- **Goal:** evidence that CoUSJ works behind a WAF (the 7 Oct instruction), without putting the demo or the scans behind one.
- **Contents:** the `waf` compose profile (`coraza-caddy` v2.6.x, OWASP CRS 4.25 LTS) on the `waf-*` staging hostnames, full profile only; `infra/waf/coraza.conf` (detection mode, blocking paranoia 1, detection paranoia 2, the log parts of 08 §16.6) and `infra/waf/cousj-exclusions.conf`; the weekly `waf-lane` job; the client error `edge_blocked` in the app (05 §4.4) and the console (06 §8.2) with their unit tests; PT-LOG-01 extended to the WAF log (08 §19.2); the measured WebSocket frame types and largest frame, with a real live-location broadcast (PT-WAF-05's case; live location is core since S0-58); the drafts of DG chapter 14 `docs/dg/waf-integration.md` (the STI integration sheet, its methods and content types taken from the integration suite's record of every call), of the SD's Annex I and of Annex J v1 (the security test plan).
- **Done when:** (1) `waf-lane` has run twice in detection mode and every would-block event is fixed or a scoped exclusion with its reason and test; (2) PT-WAF-03 (client IP through the WAF) and PT-WAF-06 (block handling) pass; (3) the normal hostnames carry no WAF (a PT-INJ payload reaches the application's own refusal); (4) PT-LOG-01 finds no token and no coordinate in the WAF log; (5) the sheet draft is merged with the values measured so far.
- **Blocking mode:** switched on at the start of B99; not a separate step.
#### B51 · Core docs: technical documentation and dossier chapters
**Phase** 3 · **Depends on** B50a (B50 until Wed 7 Oct 2026, ADD-SEC) · **Refs** §9.2; 08 §23 P3, §24
- **Contents:** TD chapters 01–10, 12, 13 and 16 for the core, with the generated parts in place; SD chapters 0–6 and 8–16 for the core (08 §23 P3).
- **Done when:** no `TODO(docs)` in these chapters; the student's review notes resolved.

#### B52 · Core docs: user guide and installation guide draft
**Phase** 3 · **Depends on** B51 · **Refs** §9.2
- **Contents:** UG chapters 01–05 for the core (screenshots from the Maestro flows) and the AG draft (UG 07–08 moved there); the DG draft split 06a–06c with chapter 14 from B50a's sheet and chapter 15's runbook index; the docs index draft (amended Wed 7 Oct 2026, `BUILD-STEPS.md` §10); IG chapters 01–10 as a draft (the stranger test comes in B107); **the DG core draft** (compose profiles, TLS, the identity switch, migrations, backups and restore, as run on staging) so that the brief's "guide d'installation et de déploiement" exists at G-Q (critic pass).
- **Done when:** the chapters are complete for the core; a fresh clone on the PC follows the IG draft to a running app (transcript).

#### B53 · Bug bash and hallway usability test
**Phase** 3 · **Depends on** B52 · **Refs** PLAN QG-5; 07 D10 (method)
- **Goal:** find what the automated suites miss.
- **Contents:** the core demo script run on the phone, the API 26 emulator and the iOS simulator; two people (at least one non-technical or PSG-like) for about 20 minutes each on staging with fictitious accounts; taps per task and hesitations noted anonymously; every finding filed with a severity.
- **Done when:** every finding is an issue with its severity; the list is triaged by the student.
- **External:** two participants (the student organises them).

#### B54 · Core fix round (B54.1 …)
**Phase** 3 · **Depends on** B53
- **Goal:** fix what B49–B53 found. Bug fixes only, no feature.
- **Contents:** one sub-step PR per fix (`B54.1`, `B54.2` …), each with its regression test failing first.
- **Done when:** 0 open P0; every P1 fixed or accepted with a written reason; every hallway finding fixed or accepted with a reason.

#### B55 · Core demo tape and the core quality gate (G-Q)
**Phase** 3 · **Depends on** B54
- **Goal:** answer *"If we stopped here, could we submit and do well?"*
- **Contents:** the recorded core demo (the demo script's core path on the phone and the emulator, timed, on CST with the second-campus "Where to?" scene, §9.2; student personas only, S0-18; the iOS evidence videos); **a core deck v0** (about 10 Marp slides: problem, solution, the core loop, security, architecture, honest limits) so that every brief deliverable exists at G-Q (critic pass); the gate review.
- **Checks:** B49–B54 done; every brief function and every security row of the RCM has evidence on the core build; the core docs of B51–B52 merged; zero quarantined flows; the answer **yes**, recorded by the student.
- **Evidence:** `docs/gates/G-Q.md`; the tape in the archive; tag `v0.3.0`. **No:** another fix round (B54.n), then the gate again.

### 10.8 Phase 4: the extras, strictly one at a time (B56–B97)

Every extra runs: design pass → build steps → mini-gate. Its `features.*` flag stays OFF until the mini-gate turns it ON in staging (X2 has none since S0-58: the setting `traffic.provider`, `none` by default, is set in staging as S-TRF-1 allows). At each mini-gate the remaining-work note (§10.2 rule 3, informational) and the student's choice, next extra or Phase 5 (rule 4), are recorded.

#### X1 · Profile photo and car details

**B56 · X1 design pass** · Depends on B55 · Refs 07 §12.1 (extras), 05 M45–M47
- A re-check of the photo and car editor's F2 boards (drawn in B00, S0-26) against the built core, with the DR checks, recorded in `docs/design/review-log.md`. Done when the student signs the design pass.

**B57 · Vehicle models and car details** · Depends on B56 · Refs 04 V-1, §7; 02 (`vehicle_models`, `vehicles`); 05 MOB-X1 · security-critical
- **Contents:** the `vehicle_models` seed script (`tools/vehicle-models/`, EPA and ADEME with source, licence and date on every row, year-bounded aliases, 04 §7); `vehicles` (model, colour, plate); the make → model → year picker; "I can't find my model" → a category fallback (the review queue itself ships with X3, 06 AC-13, because 02 tags `review_*` X3); `features.vehicles`.
- **Done when:** (1) the seed is reproducible (two runs, same rows); (2) no free-text consumption field exists (schema test); (3) the plate is readable only as 08 §6.3 allows (the column privilege row); (4) `e1-01`'s car part passes.
- **Amended Tue 13 Oct 2026 (S0-102; 05 M19):** M19's car row: the default car's model over "{{colour}} · your default car", → M46; with no car, "Add a car" → M47.

**B58 · Profile photo** · Depends on B57 · Refs 08 §6.9, §23 X1; 05 §15 · security-critical
- **Contents:** `media-upload` with metadata stripping; the private `avatars` bucket; signed URLs; photo removal; the report category for photos.
- **Done when:** PT-STO-01…03 pass (no listing, no foreign fetch, no metadata in stored photos); `e1-01`'s photo part passes.

**B59 · Console for X1** · Depends on B58 · Refs 06 CON-X1, §9.13
- **Contents:** photo removal, photos in report evidence, the vehicle block on the user page (the vehicle review queue moved to B71, 06 AC-13).
- **Done when:** Playwright + axe; review decisions audited.

**B60 · X1 mini-gate (G-X1)** · Depends on B59
- **Checks:** the photo and the car appear only in ride contexts (search results, requests and invites, the trip page, chat); the core suite green; `features.vehicles` and `features.photos` ON in staging; the UG, TD and SD sections; a clip; the remaining-work note (informational) and the next-extra-or-Phase-5 choice. Tag `v0.4.0`.

#### X2 · Traffic provider (amended Thu 8 Oct 2026, S0-58: live location, live ETAs, arrival detection and late-arrival marks moved to the core, B38a–B38c)

**B61 · X2 design pass** · Depends on B60 · Refs 07 §12.1; 04 §3.6 (the traffic adapter and its hint), T-1; 06 C02 (quota tile), C10 (traffic settings)
- A re-check of the F2 frames (drawn in B00, S0-26) that show the traffic provider (the ETA source and the console's quota tile) against the built core; no mini hallway test (S0-58: the consent sheet and the live states are core now). Done when signed.

**B62 · Moved to B38a** (Thu 8 Oct 2026, S0-58): live sessions and sharing are core; the id stays as this stub.

**B63 · Moved to B38b** (Thu 8 Oct 2026, S0-58): live ETAs, with the pickup range, are core; the id stays as this stub.

**B64 · Traffic-provider adapter** · Depends on B61 and B38b (B63 until Thu 8 Oct 2026, S0-58) · Refs 04 §3.6, T-1 (spike S-TRF-1), §3.9 (the adapter checks), §5.6 step 3; 01 ARCH-14, §9.2
- **Contents:** spike S-TRF-1 (does Mapbox `driving-traffic` have Lebanese traffic on the card-free trial? 04 D4-7, OQ4-2; TomTom has no Lebanon coverage and Google needs billing [V, 01 §9.2]); the Mapbox adapter behind `traffic.provider`, called only when a person publishes, previews a stop or starts a trip, with stop coordinates only (critic pass: no periodic live call; Mapbox Product Terms §1.9); the budget guard; the console usage view; the cost-table text; the traffic hint wired into the core `eta-live` (B38b; S0-58).
- **Done when:** the fallback is proven with the key removed; the quota banner appears at 80 %; the cost table cites the spike's verified numbers.
- **External:** a traffic API key created by the student, only if the spike finds a free tier without a card. Default: `traffic.provider = 'none'`; the free OSRM estimate carries every ETA (APP-CONCEPT §6).

**B65 · Moved to B38c** (Thu 8 Oct 2026, S0-58): arrival detection and the late-arrival marks are core; the refunds stay with X6 (B85); the id stays as this stub.

**B66 · Console for X2** · Depends on B64 (B65 until Thu 8 Oct 2026, S0-58) · Refs 06 CON-X2
- **Contents:** the traffic settings and the quota tile only (amended Thu 8 Oct 2026, S0-58: the live-location switch, the late-arrival contests, the campus geofence, the arrival rule groups and the demo timing profile moved to B45).
- **Done when:** Playwright + axe.

**B67 · X2 mini-gate (G-X2), traffic only** · Depends on B66
- **Checks** (amended Thu 8 Oct 2026, S0-58: the live checks and the store declaration drafts moved to G-C, B48): the fallback to the OSRM estimate with the key removed; no live position and no member identifier sent to the provider (PT-LOG-01, routing part; 08 §23 X2); the core suite green; `traffic.provider` set as chosen in staging; UG, TD and SD sections; a clip; the remaining-work note (informational) and the next-extra-or-Phase-5 choice. Tag `v0.5.0`.

#### X3 · Fair pricing (fuel, electricity, rush hour, driver half-share, US$1 minimum, legal ceiling) and Impact USJ

**B68 · X3 design pass** · Depends on B67 · Refs 07 §12.1, 05 M57, the price rows and the Impact card; 06 C12–C14
- A re-check of the F2 frames (drawn in B00, S0-26) for the cost share on publish and on cards, "How is it calculated?", the Impact card, against the built core. Done when signed.

**B69 · Price data pipeline** · Depends on B68 · Refs 04 P-1, §7.10; 02 (`fuel_prices`, `fx_rates`, `electricity_prices`, `pricing_settings`); research 11 §1.6
- **Contents:** `fuel-price-fetch` (IPT, cross-checks, every table waiting for an admin approval); `fx_rates`; `electricity_prices` (admin-set); `pricing_settings` (versioned); the console pricing pages (06 §9.12).
- **Done when:** 04 §7.10's pipeline checks pass (the real IPT anomalies as fixtures reject or hold); an unapproved table never prices a trip (pgTAP).
- **External:** reading IPT's public page at a low rate with attribution; an official feed is for STI to request later (research 11 §1.4). Default if refused: manual admin entry with a source URL.

**B70 · Seat price** · Depends on B69 · Refs 04 P-2; 03 §2 (`private.seat_price`); 08 §11, §23 X3 · security-critical
- **Contents:** `private.seat_price` with the fuel and electric formulas, the rush-hour factor, the driver weight 0.5, the US$1.00 minimum, rounding down to US$0.05, the legal ceiling, the driver's lower-or-free override, the lock at acceptance; wired into request, accept, renewal and settlement (03 §9 X3).
- **Done when:** (1) the golden cases G1–G10 and L1–L7 pass (04 §7.8; §4.7 here cross-checks G1–G3); (2) T-PRC-* and PT-PRICE-01…03 pass (a client-sent price or consumption is ignored; a raised price is refused); (3) the session is recorded.

**B71 · The price in the app and the console's cost-sharing page** · Depends on B70 · Refs 04 §7 (UI text); 06 CON-X3a; 05 MOB-X3
- **Contents:** the cost share on publish, cards, the request sheet and bookings; "How is it calculated?"; LBP display; the wording rules (a "cost share", never a fare, 06 R-13); the console's vehicle review queue (06 §9.13, AC-13) with `vehicles.review_*`.
- **Done when:** `e3-01` passes; the banned-words check passes; the breakdown screen matches the golden numbers.
- **Amended Tue 13 Oct 2026 (S0-102; 05 M19):** M19's price row ("$1.65 per seat", "Drops as more join") opens a short sheet: "Share per seat", the suggestion line, the field "Your share (up to {{suggestion}})" (07 §8.3; S0-160) (at least $1.00), Free, "How is this calculated?" (M57), Done; the client never sends a price above the suggestion.

**B72 · Impact USJ** · Depends on B71 · Refs 04 I-1, §8.3; 06 CON-X3b
- **Contents:** `impact_records`, `impact_totals`, the in-app figure (km shared, CO₂ avoided, money saved; always labelled an estimate), the console stats block.
- **Done when:** I1–I4 pass; the methodology screen cites its sources.

**B73 · X3 mini-gate (G-X3)** · Depends on B72
- **Checks:** the golden values reproduced on staging; the core suite green; `features.pricing` ON in staging; UG, TD and SD sections; a clip; the remaining-work note (informational) and the next-extra-or-Phase-5 choice. Tag `v0.6.0`.

#### X4 · Double-blind ratings and reliability counts

**B74 · X4 design pass** · Depends on B73 · Refs 05 M48, M49. Done when signed.

**B75 · Ratings** · Depends on B74 · Refs 03 §3.14, §9 X4; 08 §13.5 · security-critical
- **Contents:** `ratings`; `submit_rating`; `ratings-prompt`; stars and positive tags; the reveal when both have rated within 7 days; the average after 3; a private report offered at 1–2 stars.
- **Done when:** RU-RATE and T-RATE-* pass; 03's T-VER-6 rating part passes (a 1-star rating leaves the Verified mark unchanged; pgTAP: `profiles.verified_at` as it was; index S0-38); `e4-01` passes.

**B76 · Reliability counts on ride cards** · Depends on B75 · Refs 03 §3.13; 06 CON-X4
- **Contents:** the counts (late cancellations, no-shows, late arrivals) through an RPC only; the cards; the console's ratings on the user page.
- **Done when:** the counts match the seeded events (pgTAP); matrix rows; RNTL.

**B77 · X4 mini-gate (G-X4)** · Depends on B76
- **Checks:** double-blind proven; the core suite green; `features.ratings` ON; docs; a clip; the remaining-work note (informational) and the next-extra-or-Phase-5 choice. Tag `v0.7.0`.

#### X5 · Emergency screen (« Urgence »)

**B78 · X5 design pass** · Depends on B77 · Refs 05 M50; 05 Q1 (the English label). Done when signed.

**B79 · Emergency screen** · Depends on B78 · Refs 03 §9 X5 (`get_trip_share_card`); 08 §23 X5; 06 CON-X5; research 09 §7
- **Contents:** 112, 140 and 125 as admin-configurable numbers, each with a source and a "checked on" date; sharing the trip details through the OS share sheet; no monitoring promise; the iOS fallback text (the simulator has no dialer); the console settings.
- **Done when:** `e5-01` passes (the Android dialer intent, the iOS fallback, airplane mode); the wording review is recorded.

**B80 · X5 mini-gate (G-X5)** · Depends on B79
- **Checks:** the core suite green; `features.urgence` ON; docs; a clip; the remaining-work note (informational) and the next-extra-or-Phase-5 choice. Tag `v0.8.0`.

#### X6 · Wallet in « MODE TEST » (MockWallet)

**B81 · X6 design pass** · Depends on B80 · Refs 05 M51–M56b; 06 C15–C17
- A re-check of the F2 frames (drawn in B00, S0-26) with « MODE TEST » everywhere, against the built core and against the payment partner's hosted flow once it is known (07 §12.1), and a 3-person mini hallway test. Done when signed.

**B82 · Ledger, provider and kill switch** · Depends on B81 · Refs 03 §3.19, §9 X6, DL-15; 08 §10; 02 DM-11; research 10 §4 · security-critical
- **Contents:** `packages/wallet` (`WalletProvider`, `WalletCaps`, MockWallet); `wallet_accounts`, `wallet_journals`, `wallet_ledger` (append-only, double entry, hash chain), `wallet_provider_events`; the invariants job; `wallet.enabled` (the kill switch returns every open hold, DL-15); the legal ceilings as read-only settings.
- **Done when:** every journal sums to zero (pgTAP); an overdraft is refused; clients cannot write any `wallet_*` table; the kill switch makes every wallet RPC refuse; T-WAL-* for this part pass; the session is recorded.

**B83 · Top-up, balance and history** · Depends on B82 · Refs 01 §2 (`pay.*` MockWallet service); 08 §10.9; 05 MOB-X6 · security-critical
- **Contents:** the MockWallet top-up page opened in the system browser (never a WebView; no card field); signed, replay-proof webhooks; `wallet_topups`; balance and history screens; the limits (US$3,000 balance, US$10,000 incoming a month, admin-lowerable only).
- **Done when:** a forged and a replayed webhook are refused and audited (PT-WAL); the limits pass their boundary cases; `e6-01`'s top-up part passes.

**B84 · Hold on accept, release on arrival** · Depends on B83 · Refs 03 §3.19, §4.11, DL-4, DL-7; research 12 §2 · security-critical
- **Contents:** the balance check at acceptance and the hold at the locked price; `release-due` after the contest window (tiers T0/T1/T2, DL-4); the final charge `min(locked, share at the final roster)` (DL-7); refunds.
- **Done when:** the double-spend race gives one hold (PT-WAL); the release tiers pass with `p_now`; `e6-01` passes.

**B85 · Money rules for cancellations, no-shows and late arrivals** · Depends on B84 · Refs 03 §3.5, §3.10–§3.12; APP-CONCEPT §2 · security-critical
- **Contents:** 50 % to the driver for a passenger cancel under 2 h; 100 % for a confirmed no-show; a full refund when the driver cancels; 50 % back after 5 min late and 100 % after 15 min; contests keep the money held for an admin.
- **Done when:** every rule's money split is tested with balanced journals, RU-LATE's refund part (50 % / 100 %) among them; 03's T-LATE-7 share part passes: an upheld `late_arrival` contest returns every passenger's share to `price_final` (balanced journals); `e6-02` passes.

**B86 · Withdrawal and limits** · Depends on B85 · Refs 08 §5.9 (step-up), §10.5; 02 (`withdrawals`)
- **Contents:** withdrawals to Whish, OMT or a bank account (mock destinations), step-up re-authentication, the monthly incoming limit, the minimums.
- **Done when:** `e6-03` passes; a withdrawal without a fresh sign-in is refused.

**B87 · Console for the wallet** · Depends on B86 · Refs 06 CON-X6a, CON-X6b, CON-X6c, §9.15–§9.17 · security-critical
- **Contents:** the overview with the kill switch and limits; disputes and blocked releases; the read-only ledger explorer; « MODE TEST » on every page.
- **Done when:** Playwright + axe; every money action needs a reason and is audited; the banner is present on every page (06 R-14).

**B88 · X6 mini-gate (G-X6)** · Depends on B87
- **Checks:** PT-WAL-01…06; the attack script's wallet attempts refused; the core suite green; `features.wallet` and `wallet.enabled` ON in staging only; the dossier's money chapter; the partner go-live checklist in the DG; a clip; the remaining-work note (informational) and the next-extra-or-Phase-5 choice. Tag `v0.9.0`.

#### X7 · Comforts

**B89 · X7 design pass** · Depends on B88 · Refs 05 M27 (instant booking), M71 (group chat, extends M42), M65, M69, M70, M17 (place search). Done when signed.

**B90 · Instant booking** · Depends on B89 · Refs 03 §9 X7; 08 §23 X7 · security-critical
- Same accept guards and hold as B33/B84. Done when `e7-03` passes and the race test still gives one seat.
- **Amended Tue 13 Oct 2026 (S0-102; 05 M19):** M19's Instant booking row, "Passengers book without waiting for you", a switch, off by default.

**B91 · Saved-search alerts** · Depends on B90 · Refs 08 §23 X7 (≤ 5 per member, deleted with the account)
- Done when `e7-02` passes and the inventory rows exist.

**B92 · Group chat** · Depends on B91 · Refs 05 (`conversations.kind = trip_group`); 08 §23 X7 · security-critical
- Members = accepted passengers + driver; every chat rule kept. Done when the Realtime membership tests pass after roster changes.

**B93 · Per-type notification settings** · Depends on B92 · Refs 05 (`notification_preferences`)
- Done when each setting suppresses exactly its push type and never the inbox row.

**B94 · Place-name search** · Depends on B93 · Refs 08 §23 X7 (curated `places` only; no third-party geocoder)
- Done when the search finds the curated places with accents and common spellings, and no member data leaves our servers.

**B95 · Admin stats page** · Depends on B94 · Refs 06 CON-X7, §9.14; 08 §23 X7 (no cell below 5 members)
- The member role appears only as totals, never per member (index S0-37). Done when the aggregates match the seed and small cells are suppressed.

**B96 · Offline trip card** · Depends on B95 · Refs 05 §9.3; 08 §23 X7
- Stored encrypted like the session and deleted after the trip. Done when `e7-01` passes.

**B97 · X7 mini-gate (G-X7)** · Depends on B96
- **Checks:** each comfort's flag ON in staging; the core suite green; docs; a clip. Tag `v0.10.0`.

### 10.9 Phase 5: polish and deliverables (B98–B114)

No new feature in Phase 5. The order puts every code-changing step before the freeze (B110), and everything filmed or packaged after it.

#### B98 · Feature-freeze record
**Phase** 5 · **Depends on** the last mini-gate passed and the student's record that the wanted content is done (§10.2 rule 4: per content, not on a date)
- **Contents:** `docs/gates/feature-freeze.md`: which extras shipped (flags ON in staging), which did not (flags OFF, listed as known limitations and as roadmap items with their designs), and the list of Phase 5 steps still to do.
- **Done when:** the student signs the record; every flag's state in staging matches it.

#### B99 · Self-pentest (B99.1 … for the fixes)
**Phase** 5 · **Depends on** B98 · **Refs** 08 §25 · security-critical
- **Contents:** first the `waf-lane` switched to blocking mode (`WAF_ENGINE_MODE=On`) and green, with PT-WAF-01..06 (01 §7.4, 08 §16.6; added Wed 7 Oct 2026, ADD-SEC); then the full 08 §25.4 catalogue on local and staging only (08 §25.1–§25.2), including PT-WAL and PT-PRICE for the extras that shipped, and PT-LIVE and PT-ARR (core since S0-58); each finding in the register with CVSS v4.0 and 08 §18.4's fix time; fixes as sub-steps with regression tests and retests.
- **Done when:** every finding is closed with its retest evidence or accepted with a reason; the pentest report is in `evidence/pentest/<date>/`.

#### B100 · Production readiness
**Phase** 5 · **Depends on** B99 · **Refs** 01 ARCH-15, §5.5, §7.2; 08 §23 P5 · security-critical
- **Contents:** the Caddy build with `caddy-ratelimit`, keyed on the full client IP, with PT-RATE-05 re-run against the edge limits and their production values sized for NAT (08 §14.2; amended Wed 7 Oct 2026, ADD-SEC); the production preflight rules (no `idp-dev`, no `mockwallet`, no `waf` (01 §5.4.4, §6.5; added Wed 7 Oct 2026, ADD-SEC), Azure only); the self-host hardening (proxy limits, encrypted backups, image digests, Trivy clean); runbooks RB-03 (rotation), RB-IR (incident), RB-MFA-RESET, restore and deletion requests, plus the eleven of DG chapter 15 and the maintenance calendar (amended Wed 7 Oct 2026, ADD-DOC-MAINT). Of the new ones, RB-OSRM-REFRESH and RB-UPGRADE-STACK are walked on staging; the others are desk-checked against their scripts, and RB-AUTH-RELINK stays a stub.
- **Done when:** `compose-smoke` in production mode passes with the forbidden profiles refused; Trivy shows 0 Critical with a fix; RB-03, RB-IR, RB-MFA-RESET, restore and deletion requests, plus RB-OSRM-REFRESH and RB-UPGRADE-STACK, have each been walked once on staging (transcript); the other runbooks of DG chapter 15 are desk-checked against their scripts, and RB-AUTH-RELINK stays a stub (amended Wed 7 Oct 2026, ADD-DOC-MAINT: this said every runbook is walked on staging).

#### B101 · Load test
**Phase** 5 · **Depends on** B100 · **Refs** §4.13; 01 §15; 04 §2.8
- **Done when:** the k6 morning-peak run meets §4.13's targets on the largest free host (the full-profile Oracle A1, or the PC from its own network; the host size stated, the pilot VM extrapolated, 01 AC-ARCH-14), or the gap is documented with its cause; the EXPLAIN plans and the report are in `evidence/load/` and the TD.

#### B102 · Accessibility pass
**Phase** 5 · **Depends on** B101 · **Refs** 07 §9.3; 05 §14
- **Contents:** 07 §9.3's per-screen protocol on every core screen and every shipped extra's screens, in code: TalkBack, font 2.0, landscape, contrast, targets; fixes for any AA failure.
- **Done when:** every core screen passes WCAG 2.2 AA per 07 §9.1 (the results table in the TD's quality chapter); fixes merged with their tests.

#### B103 · Usability test (B103.1 … for the fixes)
**Phase** 5 · **Depends on** B102 · **Refs** PLAN W8.5
- **Contents:** 3–4 people (a student, a teacher-like and a PSG-like profile) for about 30 minutes each on the Android phone with fictitious accounts; the tasks are the demo script's scenes; anonymous notes; the top findings filed.
- **Done when:** every finding is fixed (bugs, as sub-steps with tests) or listed for a later version with a reason; the findings summary is ready for a deck slide.
- **External:** participants (the student organises them).

#### B104 · Demo data v2
**Phase** 5 · **Depends on** B103 · **Refs** 02 §14; PLAN W9.8
- **Contents:** the generator extended for believable density on every active campus (each campus's "Where to?" shows drivers already making that trip, both directions; campus update of 2 Oct 2026): two weeks of past completed commutes, ratings, chat lines, notifications, seeded reports for the moderation scene, and, if X6 shipped, top-ups, holds, releases and a late-cancel split in the ledger (MODE TEST); histories that give the Verified mark to Karim Haddad, Maya Khoury and Léa Azar (she keeps it after her confirmed no-show) and leave it off a new member such as Jad Tannous and off at least one generated driver with no completed drive (index S0-35, S0-38, 02 §14.3).
- **Done when:** `demo:reset` stays under 30 s; the PII scan passes; every demo scene has the data it needs.

#### B105 · Technical documentation complete
**Phase** 5 · **Depends on** B104 · **Refs** §9.2
- **Done when:** every TD chapter is complete with no `TODO(docs)`; the generated parts are current; the PDF builds; the student has signed it off.

#### B106 · Security & Privacy Dossier complete
**Phase** 5 · **Depends on** B105 · **Refs** 08 §24, §25.7
- **Contents:** every chapter and annex of 08 §24; the evidence pack from `security:all` on the current commit; the self-assessment checklist re-ticked; STI's template mirrored if it arrived by Fri 18 Dec (08 OQ-S8).
- **Done when:** no `TODO(docs)`; every brief security line has its evidence link (08 §2); the PDF builds; signed off.

#### B107 · Installation guide complete and the stranger test
**Phase** 5 · **Depends on** B106 · **Refs** §9.2; PLAN W15.2
- **Contents:** the IG finished; a classmate on a clean Windows PC follows it, timed from `git clone` to the seeded app on the emulator (the prerequisites' installation timed separately); every stumble fixed in the IG.
- **Done when:** the classmate reaches the running app in 30 minutes or less after the prerequisites; the log is in `evidence/stranger-test/`.
- **External:** a classmate (the student asks).

#### B108 · Deployment guide complete, the DG rehearsal and the DEP clip
**Phase** 5 · **Depends on** B107 · **Refs** §9.2; 01 §5.4–§5.6, ARCH-15
- **Contents:** the DG finished; the rehearsal: a fresh VM of the staging type built by following the DG word for word (compose, TLS, identity, migrations, demo seed, backup, restore); the old staging host kept until the new one is green (when a second host exists; see External); the **DEP clip** recorded during the run (real timer).
- **Done when:** the rebuilt host passes `smoke.sh` and the restore drill; the transcript and screenshots are in `evidence/dg-rehearsal/`; with two hosts, the student chooses which one stays and deletes the other.
- **External:** a throwaway host for the rehearsal, free (student answer, 28 Sep 2026: free options only): a few hours of a fresh VM on the Azure for Students credit, big enough for the staging profile (with Oracle hosting staging, the credit is still nearly whole: hosting order of 28 Sep 2026; that profile is then the full one, ≈ 5.3 GB, so an 8 GB B2as v2 at about US$0.09 an hour [V, 01 §5.6.1], not option (b)'s 4 GB B2als v2; verifier fix, 28 Sep 2026), which serves the same free hostname and Keycloak issuer once `dns-update.sh` points the name at it; the old host stays as the rollback until then (01 AC-ARCH-15). If the credit is gone, or the subscription refuses such a VM [U], and staging is the Oracle A1, which already uses the whole A1 allowance, the A1 is rebuilt **in place** by replacing its boot volume (never terminated: a terminated A1 may not come back, 01 §5.6.3 capacity [I]), with a fresh backup as the rollback. A fresh WSL distro on the PC can rehearse the DG only under the PC's own Tailscale name (the DuckDNS name cannot reach a PC behind NAT), so it does not prove the same-hostname check (verifier fix, 28 Sep 2026).

#### B109 · User guide complete
**Phase** 5 · **Depends on** B108 · **Refs** §9.2
- **Done when:** every UG chapter (core and shipped extras, FAQ) and every AG chapter is complete (amended Wed 7 Oct 2026: the moderator and admin guides moved to the AG); the screenshots are regenerated from the latest green nightly; the in-app FAQ text matches; signed off.

#### B110 · Code freeze (G-FREEZE)
**Phase** 5 · **Depends on** B109
- **Contents:** the version-bump PR to `1.0.0-rc.1`; `security:all` on that SHA; the SBOM and the licence report; the final builds (the signed staging APK; the iOS simulator `.app` and the evidence videos; the iOS 18 older-runtime run, 05 §17; TestFlight if AT-2 happened); MobSF on the release APK.
- **Done when:** the tag `v1.0.0-rc.1` exists (the student) and its release draft carries every asset; from now on only P0 fixes, each with a written reason.

#### B111 · Backup video and the SEC and DEP clips
**Phase** 5 · **Depends on** B110
- **Contents:** a 3–4 minute video on real devices in the student's own voice, English with captions, showing the core path and the shipped extras (iOS parts labelled as simulator unless AT-2); the SEC clip from `security/demo-attacks.sh` on the local stack (08 §25.7, amended Thu 24 Dec 2026); the DEP clip cut from B108's recording.
- **Done when:** the three files are in the archive with their SHA-256 in `evidence/index.md`, and each plays from a logged-out browser link.

#### B112 · Deck, Q&A bank and rehearsals
**Phase** 5 · **Depends on** B111 · **Refs** AT-7
- **Contents:** the deck (from the demo script, the RCM and the evidence; every number with a dated source; the honest limits of APP-CONCEPT §6; every USJ campus in version 1, and the taxi-like look with carpool behaviour: a passenger only joins trips drivers already make, no driver is dispatched, Law 243/2012, index S0-33; screenshots and personas show students only, S0-18; the version 1 → version 2 slide); at least 20 prepared answers (`qa-bank.md`); at least two full rehearsals, one with a friend playing an STI juror, logged in `rehearsal-log.md`; the fuel figures and legal texts re-checked in the last week.
- **Done when:** a rehearsal fits the format (AT-7, default 10 + 5 minutes) with `demo:reset` run three times without a failure.

#### B113 · Handover plan and recorded walkthrough
**Phase** 5 · **Depends on** B112 · **Refs** the brief (*transfert de compétences*); §9.2
- **Done when:** `handover-plan.md`, `accounts-inventory.md` and `first-week-for-sti.md` are complete; a 15-minute architecture walkthrough is recorded and archived.

#### B114 · Submission (G-SUBMIT)
**Phase** 5 · **Depends on** B113 · **Target** Thu 14 Jan 2027 (buffer Fri 15 Jan; hard deadline Mon 18 Jan 2027, 13:00 Beirut)
- **Contents:** the PDFs built in CI (the docs index, TD, FS, IG, DG, UG with the French quick-start, AG, SD, RCM, handover plan; amended Wed 7 Oct 2026, ADD-DOC); the GitHub invitation; the archive on the student's USJ OneDrive (zip + `git bundle` with the full history); the APK link; the videos; LICENSE, NOTICE and the licence letter; `AI-USAGE.md`; the jury access kit; the cover e-mail (written and sent by the student) asking for an acknowledgement.
- **Done when:** every link opens from a logged-out browser; the student has sent the e-mail; the version-bump PR to `1.0.0` is merged and the tag `v1.0.0` exists; staging stays up at least until Sun 28 Feb 2027 (01 §5.1).

### 10.10 External dependencies and their default paths

| Dependency | Needed by | Answer wanted | Default if no answer or no |
|---|---|---|---|
| AI-assisted development allowed (no longer asked: removed from the e-mail on Mon 28 Sep) | every step | Fri 16 Oct | allowed with disclosure; AT-6 if refused |
| STI test app registration and test accounts (item 1) | AT-1 branch A | Fri 16 Oct; STI's part done by Fri 18 Dec | our own Entra test directory (AT-1 branch B) + Keycloak; the DG's registration guide |
| PSG and part-time teachers' accounts (item 1) | the TD's limitations | Fri 16 Oct | no alternative login; the limit and STI's remedy documented |
| Apple team (item 2) | AT-2 | Fri 30 Oct | simulator-only iOS, labelled honestly; no $99 fee |
| The wallet principle and a partner (item 3) | X6 wording, the kill-switch default | Fri 16 Oct | MockWallet in « MODE TEST »; "ready for USJ's decision" |
| Logo files and charte (item 4) | AT-3 | Fri 16 Oct | 07 §2's fallback |
| STI's stack preferences (item 5) | AT-5 | Fri 16 Oct | continue; exit paths documented |
| Finish level and English (item 6) | AT-4, Phase 5 | Fri 16 Oct | English; an MVP built to the quality rule |
| Presentation format (item 7) | AT-7, B112 | before B112 | 10-minute pitch + 5-minute demo + Q&A |
| GitHub Pro (Student Pack) | B02 protection, §5.10 budget | before B02 | hook + deny rules; the 2,000-minute budget |
| A free staging host and the free DuckDNS name (free options only, student answer 28 Sep 2026; hosting order of 28 Sep: Oracle first) | B16 | before B16 | 01 §5.6.3's order: (a) Oracle Always Free (retry another availability domain, or later, on "out of host capacity") → (b) Azure credit, only if (a) fails → (c) the PC + Tailscale Funnel, the demo backup; `sslip.io` names at $0 |
| Azure for Students | B16 (option b, only if Oracle fails), B17 (backup blobs), AT-1 (the Entra test directory) | before B16 | staging on (a) or (c); backups to the free target of 01 §13.1; the watchdog needs no VM (01 §14.4); AT-1 branch B unavailable, so Keycloak stays the demo login |
| Mapbox Lebanese traffic on the card-free trial (S-TRF-1) | B64 | at B64 | `traffic.provider = 'none'`: the free OSRM estimate only |
| The campus answers (campus update of 2 Oct 2026: drop-off gates, the Taanaïl point, the Zahlé and CLN points, outlines, codes; index OQ-EB-35 … OQ-EB-42, OQ-EB-16) | B44 (gates as places), B38c (geofences; B65 until S0-58), B104 (demo density) | not in the sent e-mail (a follow-up is the student's call) | 02 §14.1's seed as written: reference points, no gate, null geofences (04's 300 m circle), all 9 campuses active; each answer is a data change, not a migration |
| IPT permission for the fuel page | B69 | USJ asks later | low-rate reading with attribution; manual entry fallback |
| Outside people (hallway, usability, stranger tests) | B00, B53, B103, B107 | when the step starts | the step waits; no substitute for real people |

### 10.11 Known execution traps and where they are handled

| Trap (PLAN §2.3 and the research) | Handled in |
|---|---|
| F3: the `ASWebAuthenticationSession` alert blocks Maestro on the iOS simulator | B21 (the three options in order, an ADR) |
| F4: the phone, GoTrue and Keycloak must share one issuer URL | B03, B07, B08 (01 §5.2.3) |
| F5: pg_cron's one-minute granularity makes pushes feel slow | B13 (`pg_net` on insert + sweep) |
| F6: OSRM has no SLA on the demo path | B15 (route fixtures), B16 (self-hosted OSRM) |
| F7: Docker Desktop's licence for large organisations | the IG default is Docker Engine (B52, B107) |
| F14: Realtime drops a client when its JWT expires | B12 (`realtime.setAuth` on refresh) |
| F15, F24: iOS `pausesUpdatesAutomatically`; partial task re-registration | B38a (was B62) |
| F16: access logs would carry coordinates | B15, B16, B17 (log redaction, PT-LOG-01, T-PV2) |
| F17: Maestro pre-grants iOS permissions and hides the prompt | B27 (the prompt clip taps it) |
| F18: a plist guard can trigger ITMS-90683 | B27 (the code-path guard instead) |
| F22: self-hosted Supabase needs 4 GB minimum, 8 GB recommended | B16 (01 AR-2, §5.4.4: the full profile on Oracle's 12 GB, option (a), or on the PC meets the recommendation; only if Azure, the lean profile on option (b)'s 4 GB meets the minimum, with a measured-peak check) |
| F23: `distanceInterval` > 0 gives a stopped car no fixes | B38a, B38c (were B62, B65) |
| F25: an Android foreground-service restart from the background throws | B38a (was B62) |
| F33: Maestro's Android mock location starts at the first location command | B38c (`setLocation` before sharing; was B65) |
| PostGIS 3.3 has no geography `ST_LineLocatePoint` | B15, B28 (cast to geometry; `stack-parity` guard) |
| A skipped required check counts as success | B02 (`ci-ok` aggregator) |
| The Supabase CLI has no advisors command | B03 (splinter) |
| Maestro's documented Android range stops at API 34 | B04 (the API 36 check, an ADR) |
| Codemagic's free minutes exist only on a personal account | B06 (a personal account; the EAS + `macos-26` fallback) |

---

## 11. Sources

Read in this pass (27 Sep 2026) [V]:
- GitHub Actions billing: included minutes (Free 2,000, Pro 3,000), macOS at $0.062 and Linux at $0.006 a minute, standard runners free on public repositories: https://docs.github.com/en/billing/concepts/product-billing/github-actions
- Protected branches on private repositories need GitHub Pro or higher: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- A job skipped by a condition reports "Success" and does not block a merge even when required: https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions
- GitHub Student Developer Pack ("Free GitHub Pro while you are a student"; $100 Azure credit for students 18+): https://education.github.com/pack
- Codemagic free tier (250 macOS M2 minutes a month on a personal account, 500 when read on 21 Sep 2026; not available on a Team; read 21 Dec 2026): https://docs.codemagic.io/billing/pricing/
- Codemagic Xcode versions (26.4.x, 26.5, 26.6 default): https://docs.codemagic.io/specs/versions-macos/ · https://docs.codemagic.io/specs-macos/xcode-26-6/
- EAS Free plan (15 Android + 15 iOS builds a month, low-priority queue, 45-minute timeout, 60 CI/CD workflow minutes, no Maestro jobs): https://expo.dev/pricing
- Expo monorepos (pnpm supported; isolated installs since SDK 54 with the `nodeLinker: hoisted` fallback): https://docs.expo.dev/guides/monorepos/
- Expo SDK 57 default template (`expo` ~57.0.25, React Native 0.86.3, React 19.2.3, TypeScript ~6.0.3): https://raw.githubusercontent.com/expo/expo/sdk-57/templates/expo-template-default/package.json
- npm registry metadata: `typescript-eslint` 8.70.1 peer `typescript >=4.8.4 <6.1.0`; `eslint-plugin-react-native-a11y` 3.5.1 peer `eslint` up to ^8; `jest-expo` ~57.0.5 in SDK 57's bundled modules; `@testing-library/react-native` 14.0.1; `@maplibre/maplibre-react-native` 11.4.0: https://registry.npmjs.org/
- pnpm `minimumReleaseAge` (minutes; added in v10.16; default 1440 since v11): https://pnpm.io/settings/dependency-resolution
- pnpm `strictDepBuilds` and `allowBuilds`: https://pnpm.io/settings/build
- Node.js type stripping (enabled by default since v22.18/v23.6, stable since v24.12; `erasableSyntaxOnly`): https://nodejs.org/api/typescript.html
- Hardware-accelerated Android emulators on the 2-vCPU standard Linux runners: https://github.blog/changelog/2024-04-02-github-actions-hardware-accelerated-android-virtualization-now-available/
- The KVM enabling step: https://github.com/ReactiveCircus/android-emulator-runner
- `macos-26` runner image (Xcode 26.6 default; iOS 26.2, 26.4, 26.5 runtimes; image 20260907): https://github.com/actions/runner-images/blob/main/images/macos/macos-26-arm64-Readme.md
- Maestro installation (Android API levels 29, 30, 31, 33, 34, with 35 and 36 announced; iOS needs macOS and Xcode): https://docs.maestro.dev/get-started/quickstart.md
- Maestro on iOS (Xcode simulators): https://docs.maestro.dev/get-started/supported-platform/ios.md
- Supabase CLI reference (`supabase test db`; `supabase db lint --level … --fail-on …`; no advisors command): https://supabase.com/llms/cli.txt
- The advisors-in-CLI request, closed as not planned: https://github.com/supabase/cli/issues/3839
- Splinter (`splinter.sql`, the advisors as SQL): https://github.com/supabase/splinter
- Dependabot `cooldown` (version updates only, never security updates), `groups`, `ignore`: https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference
- zizmor (MIT; static analysis for GitHub Actions and Dependabot): https://github.com/zizmorcore/zizmor

Secondary sources, used only for [I] claims:
- macOS minutes drawing a private repository's included minutes at 10×: https://cicdpipelinecost.com/github-actions-pricing · https://trimci.com/learn/github-actions-billing-explained/

Carried from the research tracks and the other design sections (tags as recorded there): research 03 §2 and §5.5–§5.8 (iOS without a Mac, CI, testing stack), 05 §7–§9 (secure SDLC, fictitious data, dossier and pentest plan), 07 (synthesis, B.1 and A.2 facts), 09 §5 (what simulator videos prove), 11 §3.4 (pricing inputs), 12 §5.7–§5.8 (pgTAP time control, Maestro with simulated location); PLAN v4 §2.3 (traps F1–F34), §2.4 (demo script), §4 (workstreams, CI cadence, docs DoD, repo, CLAUDE.md outline); design sections 01–08.

---

## Open questions

Only what this section cannot settle alone; each default applies until someone answers.

| # | Question | Who decides | Recommended default |
|---|---|---|---|
| OQ-1 | ~~Where the repo lives on the PC~~ **Decided (critic pass): `C:\dev\cousj`** (01 §5.2.1 now agrees). B03 times `supabase start`, `db reset` and `functions serve`; if `db reset` exceeds 90 s or a function reload 5 s, the repo moves into WSL (`~/dev/cousj`) in one recorded ADR step, same remote | — | — |
| OQ-2 | **Resolved by the integration pass (01's `app.cousj.*` applied in 05).** **Development and staging app identifiers.** 01 §7.3 uses `app.cousj.dev` / `app.cousj.staging`; 05 §18 uses `lb.edu.usj.cousj.dev` / `.staging` | The student, with the owners of 01 and 05 | 01's `app.cousj.*`: it keeps USJ's reverse domain out of personal builds (research 07 A.2 #9) and 01 owns identifiers; `lb.edu.usj.cousj` stays reserved for USJ's store accounts |
| OQ-3 | **Resolved by the integration pass (the default below applied in 01 and 05).** **`APP_ENV` values.** 01 uses `local`, `ci`, `staging`, `production` (and `APP_ENV=local` for the development build); 05 uses `development`, `e2e`, `staging`, `production` for app builds | The student, with the owners of 01 and 05 | Server-side configuration uses 01's values; app build profiles use 05's; the guards (`cleartext-guard`, `profile-guard`) evaluate `staging` and `production`, which both sets share |
| OQ-4 | ~~Where the evidence videos are archived~~ **Decided (critic pass):** the student's USJ OneDrive, folder `CoUSJ-evidence/`, shared inside USJ's tenant at submission (never the employer's OneDrive); SHA-256 of every file in `evidence/index.md` | — | — |
| OQ-5 | ~~The deck tool~~ **Decided (critic pass):** Marp Markdown in `docs/presentation/deck/`, exported to PDF and PPTX in CI, so the deck is versioned with the evidence it cites | — | — |
| OQ-6 | ~~The latest day Phase 5 may start~~ **Answered by the student (Mon 28 Sep 2026): no date; Phase 5 starts per content** (§10.2 rule 4; 00 index OQ-ST-07) | — | Phase 5 starts when the content the student wants is done; docs are updated in every step, so Phase 5 stays short; each mini-gate shows an informational remaining-work note against Thu 14 Jan 2027 (rule 3); B103/B107 need outside people, easier before the 24 Dec closure. The extra in progress ships with its flag OFF unless its mini-gate has passed. (The critic pass's default, Mon 7 Dec 2026, is withdrawn.) *Noted Wed 7 Oct 2026:* the addendum adds about 100–140 h (`BUILD-STEPS.md` §10.3), so a dated start has been proposed for the student to decide, as index OQ-ST-28 (proposal: Mon 16 Nov 2026). Until the student answers, this answer stands |
| OQ-7 | **Resolved by the integration pass (pnpm; 08 §18 amended).** **npm or pnpm.** 08 §18.1 writes the install hygiene for npm (`package-lock.json`, `npm ci`, `min-release-age`, `@cyclonedx/cyclonedx-npm`); 01 and this section use pnpm | The owner of 08, then the student | pnpm with the equivalent controls of §2.3 (`--frozen-lockfile`, `minimumReleaseAge`, `strictDepBuilds`/`allowBuilds`, `pnpm audit`); the SBOM generator chosen in B02 |
| OQ-8 | ~~CI cadence against the free minutes~~ **Decided (critic pass):** API 34 and API 36 on alternate nights (both at every gate); the iOS lane at most once a week on mobile merges (a push run counts as that week's run), plus gates (§5.10; the free minutes fell from 500 to 250 a month, so the old cap of one run in two days was dropped, Mon 21 Dec 2026); B21 re-checks it against the measured minutes and records any change in an ADR | — | — |
| OQ-9 | **Resolved by the integration pass (04, 05, 06 and 08 now say self-hosted staging).** **Staging platform wording.** 05 §18.1 and parts of 08 still describe staging on Supabase Cloud; 01 AR-1 decides a self-hosted VPS | The owners of 05 and 08 | 01 AR-1 (self-hosted staging); this section's CI and deploy design assume it |
| OQ-10 | Campus update of 2 Oct 2026: which second campus do the core E2E flows (`pub-01`, `find-01`) and the demo's "Where to?" scene use besides CST? | Answered Wed 21 Oct 2026 (Step 0 log; demo script OQ-DS-5) | **CSH** (Humanities, Beirut): a well-mapped campus (OSM outline, high confidence) in another district than CST; the campus sweep at each gate covers the others |
| OQ-11 | Campus update of 2 Oct 2026: 04 §3.9's CI OSRM clip (bbox 35.45,33.80 → 35.72,34.05) holds the Beirut and Mar Roukoz campuses only. Widen it to all of Lebanon, or keep it and route the regional campuses only on the full graph? | The owner of 04, then the student | Keep the clip for the `db` job and `compose-smoke` (fast; their regional-campus cases use fixture routes from `packages/test-fixtures/routes/`); `routing-smoke` and the gate's campus sweep use the full Lebanon graph (§5.4, §5.9) |

---

## New names proposed

No new tables, columns or RPCs. Names for process, files, CI and tooling:

| Kind | Names |
|---|---|
| Build steps and gates | `B00` … `B114` (sub-steps `B54.n`, `B99.n`, `B103.n`), `AT-1` … `AT-7`; gates `G-F`, `G-C`, `G-Q`, `G-X1` … `G-X7`, `G-FREEZE`, `G-SUBMIT` (07 owns `UD-READY`) |
| Quality vocabulary | regression levels `R1` … `R4`; compatibility tiers `T-min`, `T-std`, `T-full`; the pass loop (passes 1–4); golden rule cases `RU-EXP`, `RU-HOR`, `RU-WIN`, `RU-DST`, `RU-HOL`, `RU-PCX`, `RU-DCX`, `RU-ABS`, `RU-CON`, `RU-LATE`, `RU-CHAT`, `RU-RATE`, `RU-MATCH`, `RU-SEAT` |
| Workflows and jobs | `pr-checks.yml` (`static`, `unit`, `db` (with `console-e2e` as its last steps; *amended Thu 17 Dec 2026, B18b part 3c*), `e2e-smoke`, `ci-ok`); `nightly.yml` (`changed`, `nightly-android-e2e`, `console-e2e` (*amended Thu 17 Dec 2026, B18b part 3c: not a job of its own: its three browsers run in `pr-suite`'s call of `pr-checks.yml`*), `log-grep`, `security-deep`); `weekly.yml` (`compose-smoke`, `android-compat`, `pseudo-locale`, `ios-sim`, `routing-smoke`, `trivy`, `zap`, `docs-pdf`); `android-e2e.yml` (reusable); `ios-sim.yml`; `ios-fallback.yml` (`eas-sim-build`, `maestro-ios`, `ios-older-runtime`); `deploy-staging.yml`; `release.yml`; `labeler.yml`; the Codemagic workflow `ios-sim-lane` in `codemagic.yaml` |
| GitHub environments | `staging` (01's), **`staging-e2e`** (new: the nightly's reset key, no reviewer), `release` |
| CI secrets and variables | `STAGING_SSH_KEY`, `STAGING_HOST`, `STAGING_KNOWN_HOSTS`, `STAGING_RESET_SSH_KEY`, `STAGING_LOG_SCAN_SSH_KEY`, `STAGING_SECRET_KEY`, `CODEMAGIC_API_TOKEN`, `CODEMAGIC_APP_ID`, `EXPO_TOKEN`, `ANDROID_UPLOAD_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (`OPS_HEALTH_TOKEN` is 01's) |
| Host script | `infra/scripts/demo-reset.sh` (installed as `/opt/cousj/bin/demo-reset.sh`, the only command of the reset key); as built (B17) `infra/scripts/log-scan.sh` is the only command of the nightly's key |
| Labels | `step`, `phase:1` … `phase:5`, `extra:X1` … `extra:X7`, `security-critical`, `e2e`, `ios-lane`, `docs:n/a`, `flaky`, `quarantine`, `blocked:external`, `P0` … `P3` |
| Workspace packages | `@cousj/config`, `@cousj/design-tokens` (07's `packages/design-tokens`), `@cousj/domain`, `@cousj/schemas`, `@cousj/api-client`, `@cousj/i18n`, `@cousj/net` (08's `packages/net`), `@cousj/test-fixtures`, `@cousj/wallet` |
| Root scripts | `mobile:dev`, `android:device`, `console:dev`, `db:reset`, `demo:reset`, `db:test`, `functions:test`, `int:test`, `e2e:android`, `e2e:console`, `db:lint`, `db:advisors`, `db:types`, `rls:gen`, `golden:gen`, `docs:gen`, `docs:check`, `docs:pdf`, `security:all`, `verify`, `verify:fast` (with 01's `dev:up`, `dev:down`, `dev:doctor`, `env:check`, `osrm:build`, `tiles:build` and 07's `tokens:build`, `tokens:test`, `tokens:check`) |
| Repo files | `CLAUDE.md`, `.claude/settings.json`, `.githooks/{pre-commit,commit-msg,pre-push}`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/step.yml`, `.github/labeler.yml`, `codemagic.yaml`, `docs/steps.md`, `docs/gates/*.md` (incl. `feature-freeze.md`), `docs/external/questions-status.md`, `docs/devices.md`, `docs/generated/*`, `docs/sd/checklist.md`, `docs/runbooks/release.md`, `docs/presentation/{demo-script.md,deck/,qa-bank.md,video/,rehearsal-log.md,jury-access-kit.md}`, `docs/handover/{handover-plan.md,accounts-inventory.md,first-week-for-sti.md}`, `evidence/index.md`, `evidence/steps/<step>/`, `evidence/stranger-test/`, `evidence/dg-rehearsal/`, `evidence/load/` |
| Test files | `e2e/maestro/quarantine.yaml`; suites `e2e/maestro/suites/{smoke,core,ios-evidence,e1,…,e7}.yaml`; `packages/test-fixtures/{personas.json,claims.schema.json,routes/,fuel/,vehicles/,golden/{pricing,eta,impact,routes,rules}.json}`; `supabase/tests/golden/{pricing,eta,impact,rules}_golden.test.sql` (04 names the first three `pricing_golden.sql`, `eta_golden.sql`, `impact_golden.sql`; the `.test.sql` suffix is `supabase test db`'s convention here); `tests/integration/helpers/jwt.ts` (withdrawn Mon 16 Nov 2026: real sign-ins instead, §4.4); `tests/integration/fakes/expo-push.ts` |
| Campus update (Fri 2 Oct 2026) | golden rule case `RU-CAMP`; the Maestro variable `CAMPUS_CODE` (a `campuses.code`, default `CST`); the **campus sweep** (R4: `find-01` once per active campus); the per-campus **snapshot routes** in `golden/routes.json`; open questions OQ-10, OQ-11. Retired here: B47's "second-campus proof" (with 03's `campus.multi_enabled`, 06 AC-14 and `single_campus_v1`) |
| Identity rules (Fri 2 Oct 2026) | one forward-reference case (§10.1: 02's `private.is_verified`, a stub from B26, the full helper with `private.verified_state` in B40); the Verified tests scheduled in B26 and B30 (RNTL, DTO schema), B40 (03's T-VER-1…8 and T-VER-10, `find-01`'s Verified check, 05 §19.2), B43 (T-VER-9), B65 and B75 (T-VER-7's X2 and X4 parts). Used, owned elsewhere: the boolean `verified` (05's read-model field; 02 §5.5 derives it, 03 owns the rule), the i18n keys `common.verified`, `person.signedInWithUsj`, `person.verifiedExplainer` (05), `VerifiedBadge` (07). Retired here: "every member appears as USJ verified" in the repo `CLAUDE.md` (§8). *(Schedule superseded by S0-38: next row.)* |
| Verified as a milestone (Fri 2 Oct 2026, S0-38) | no forward-reference case any more (§10.1: the `private.is_verified` case withdrawn); the mark goes live in B38 (the completion transitions set the column; 03's T-VER-1…4, T-VER-9, T-VER-10 and T-VER-5's no-show and late-cancel parts, and `find-01`'s Verified check, 05 §19.2), B40 (T-VER-6), B42 (a contest resolved to `completed` sets it; T-VER-2's BK-14 part, T-VER-5's dispute part, T-VER-8), B43 (T-VER-7), B65 (T-VER-5's late-arrival part; B38c since Thu 8 Oct 2026, S0-58) and B75 (T-VER-6's rating part), as 03 §8.10 schedules them. Used, owned elsewhere: 02's column `profiles.verified_at`, its reader `private.is_verified` and its set-once writer `private.mark_verified` (02 §5.5), 06's staff-only DTO key `verified_on`, the boolean `verified` (05's field, true once the column is set), the key `person.verifiedExplainer` (05; 07's words "Has completed a trip on CoUSJ"). Retired here: "nothing bad since" and "derived at read time" in the repo `CLAUDE.md` (§8), the lost-mark case (Léa Azar now shows the mark), and the B26 stub / B40 full-rule schedule |
| Tools | `tools/doctor.ts` (01's `scripts/doctor.ts`), `tools/checks/{sql-conventions,no-skipped-tests,migrations-immutable,licences,rpc-coverage,rpc-compat,scene-coverage}.ts`, `tools/ci/{pr-title,maestro-run,ios-sim-run}.ts`, `tools/ci/versions.json`, `tools/golden/gen.ts`, `tools/docs/{erd,tables,rpc,inventory,settings,config,licences,notifications,rcm,brief-trace,screenshots,security-summary,features}.ts` (`config` replaced `env` and `features` was added on Wed 7 Oct 2026), `tools/vehicle-models/` |
| Addendum (Wed 7 Oct 2026; ADD-SEC, ADD-DOC, ADD-TECH) | step `B50a` (a lettered insert after B50, like the `.n` sub-steps); weekly job `waf-lane`; gate `fs-coverage`; deliverables: the docs index « Guide de lecture » (`docs/README.md`), the FS (`docs/fs/`, cards `FS-01` … `FS-32`, `docs/features.yaml`), the AG (`docs/ag/`, `docs/ag/img/`), the CR (`docs/generated/config-reference.md`); DG chapters 06a, 06b, 06c, 14 (`docs/dg/waf-integration.md`), 15; runbooks RB-OSRM-REFRESH, RB-TILES-REFRESH, RB-PATCH, RB-UPGRADE-STACK, RB-UPGRADE-APP, RB-CERT, RB-CALENDAR, RB-JOBS, RB-DISK, RB-SCALE-OUT, RB-AUTH-RELINK (stub); the maintenance calendar; `synthese.fr.md`; `CoUSJ-Demarrage-rapide-v<version>.pdf`; `tools/docs/features.ts`, `tools/docs/config.ts` (replaces `tools/docs/env.ts`); `docs/design/README.md`; `security/licence-exceptions.yaml`; `evidence/waf/<date>/`; the rcm rows ADD-AUTH, ADD-TECH, ADD-SEC, ADD-SEC-IP, ADD-SEC-WAF, ADD-SEC-DP, ADD-DOC, ADD-DOC-ARCH … ADD-DOC-FEAT (01 owns the edge names, 08 the PT-WAF cases) |
| Live location in the core (Thu 8 Oct 2026, S0-58) | steps `B38a`, `B38b`, `B38c` (lettered inserts after B38, like `B50a`); the "moved" stubs `B62`, `B63`, `B65`. Used, owned elsewhere: the Maestro flow ids `day-03`, `day-04`, `day-05` (05 §19.2; were `e2-01`, `e2-02`, `e2-03`), the text version `live_location@v2` (08 §20.8) |
| The lean step loop (Tue 10 Nov 2026, S0-163) | the **step record** `evidence/steps/<step id, lower case>/record.md` and its template `evidence/steps/TEMPLATE.md`; the record of another PR with the same `Step:` id, `evidence/steps/<step id, lower case>/<short-slug>.md`; the **grouped dependency pass** (one PR of routine updates before each gate, on the branch `deps/<gate, lower case>`, with the footer `Step: <the gate's step id>` and the record `evidence/deps/<gate, lower case>.md`); the branch `deps/<slug>` for a security fix of a container image or a pinned Action; the short pull request template (the same file, `.github/PULL_REQUEST_TEMPLATE.md`) |
