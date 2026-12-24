# CoUSJ English copy draft: notes (UD-READY item 8)

| | |
|---|---|
| What | The English strings of the Core mobile screens, drafted as i18n keys from the locked canvas boards S1 to S11 (their F2 artboards), with the extras X1-X7 and the console in separate files |
| Drafted | Sun 18 Oct 2026, from the canvas sources in `ui-design/design/canvas-src` as they stood that day (read only) |
| Files | `en.draft.json` (Core, 523 keys), `en.draft.extras.json` (X1-X7, 147 keys), `en.draft.console.json` (console, 203 keys), this file |
| Proposed home | `docs/design/copy/en.draft.json` (and the two others beside it). **Not** `packages/i18n/en.json`: the repository's i18n check fails on any catalogue key no app code uses yet, and almost none of these is used. The draft moves into `en.json` key by key, in the build step that first uses each key. `en.json` today holds 6 `settings.about.*` keys; the draft repeats one of them (`settings.about.title`, same value) and none of the others. **This is a deviation:** 07 §12.1 D11 (line 1353) names `packages/i18n/en.json` as D11's output; the student accepts the deviation or amends D11 (conflict 28) |
| Banned words (07 §8.3) | Core: **0 hits**. Extras: 0. Console: 0. v0 had 2, 3 and 1; fix round 1 settled them with the recommended wording ("Tip: " dropped from three hints; "share" for "price"), so item 8's "banned-words check clean" now holds for these files (section 2). The student confirms those decisions |
| Coverage | All 648 distinct lines and accessible names drawn on the Core boards are accounted for: 432 are a Core key's text, 43 an extra's, 97 are data, 16 phone chrome, 13 board notes, 34 superseded copy and 13 legal-document text (section 6) |
| Revision | **v0** of Sun 18 Oct 2026 (kept unchanged in `v0/`), then **fix round 1** of Wed 21 Oct 2026 after an independent check: every change is listed in `fixes-r1.md` (60 rows carry "fix round 1" in their note; its state is kept in `r1/`), then **fix round 2** the same day after a second check: its five problems only, listed in `fixes-r2.md` (86 rows carry "fix round 2") |

## 1. How the draft is written

- **Keys** follow 05 §13.2: `feature.screen.element[.state]`, lowerCamel segments, flat (05 §13.1, S0-156: `trip.pickupRange` and `trip.pickupRange.a11y` both exist). A server code keeps its snake_case inside the key, as `errors.<code>` does (`errors.not_eligible`, `chat.quickReply.at_pickup`), and the keys 08 §20.8 already names keep 08's spelling (`live.disclosure`, `pin.search_pickup_hint`, `onboarding.age_18`). Every key passes the repository's own key-name rule (the logic of `tools/checks/i18n.ts`, copied into `tools/i18n-rules.mjs` and run over the drafts).
- **Namespaces** (fix round 1). 05 §13.1 as amended by S0-156 (line 1634): "The feature namespaces are the keys' first segment"; 05 §5 gives each screen its namespace on its Route line. The draft applies three rules, and `tools/ns-check.mjs` checks them (0 problems):
  1. A key used on **one screen** starts with that screen's 05 §5 namespace: M02 `auth.welcome.*`, M27 `trip.request.*`, M28 `trip.passengers.*`, M32 `trip.changes.*`, M37 `tripday.navigate.*`, M38 `live.consent.*`, M39 `tripday.noShow.*`, M40 `arrival.*`, M45 `profile.photo.*`, M46/M47 `vehicles.*`, M48 `ratings.rate.*`, M49 `ratings.mine.*`, and so on. Two exceptions are taken from the docs themselves: M31 uses `cancel.*`, as 05 §13.3's fixed `cancel.seat.*` keys do (S0-67; conflict 27), and M08 keeps the written `profile.driver` although S0-81 moved its route out of Profile (conflict 25). Retired screens (M04, M05, M25, M33, M34) bind nothing. M07 left the first run (S0-78), but its question is now a sheet on M21 and M27 and 05:671 says "The lines below still describe its content and rules", so its keys take its written namespace `onboarding.notifications.*` (05:672; fix round 2, was `notifications.prompt.*`).
  2. A key **shared** by several screens, or held by a component (07 §8.5 `area.component.element`: the `TripCard` `trip.card.*`, the driver row, the map chips, the tab bar, the TEST MODE marks), starts with a feature namespace the docs name: 05 §13.1's list, the first segment of a 05 §5 namespace, the prefixes of 05 §13.3/§13.4's keys (`common`, `route`, `cancel`) or 07 §8.2's vocabulary prefixes (`promise`, `money`, `invite`). 07 §8.2's `passengerRequest.*` and `request.*` give way to the screens' namespaces where the keys are one screen's (M24 `find.post.*`, M13 `requests.*`, M27 `trip.request.*`; conflict 26).
  3. Keys that 05 §13.3/§13.4, 05 §4.4 (`errors.<code>`) or 08 §20.8 name keep their names, with one exception: 08's `location.pin_explainer` becomes `pin.location_explainer`, because "location" is no namespace and the sheet is M17's (conflict 23).
  The draft also uses 7 namespaces no doc names, proposed here for the student: `block`, `help`, `legal`, `map`, `sheet`, `states`, `tabs` (`tabs` the tab bar of 05 §3.3, `states` the standard states of 05 §4.1, `map` and `sheet` the map screens of 05 §4.9, and `block`, `legal`, `help` for M63, M66 and M67, which 05 §5 gives no namespace; each is its route's name).
- **Accessible names are keys** ending in `.a11y` (or `.a11yHint` for a hint): 48 in the Core draft. They come from the boards' `aria-label`s and the boards' "read aloud" notes; a few come from 05 and 07 where no board names them (marked "doc").
- **Plurals** use i18next's `_one` / `_other` (26 Core keys). Where a board draws only one form, the other is written by me and marked "derived".
- **Directions** (fix round 2). v1 runs every trip to a campus or from it (APP-CONCEPT.md:21). A key whose text names the direction comes as a pair, `….to` and `….from`, as `trip.title.to` / `.from` already did (22 Core `.from` keys). The from forms are "derived" (no board draws them and no doc words them), except the line 05 words for every from-campus viewer: `trip.leavesCampus` "Leaves {{campusCode}} {{time}}" (05:857, 05:886, 05:977) and its spoken form `trip.leavesCampus.a11y` (05:860), marked "doc". A key with no from form says why in its note (29 keys, "To-campus only"): the arrival promise (APP-CONCEPT.md:56), the pickup range and the to-campus time fields exist only to a campus, and a few lines have a from form nobody has drawn or worded yet (section 4, Missing variants).
- **Interpolation** is `{{name}}`, never concatenation. A line with two counts ("1 rider booked · 2 seats left") uses i18next nesting, `$t(key, {"count": {{n}}})`, so each part keeps its own plural; the repository's i18n code already understands `$t(...)` (its pseudo-locale keeps it and its unused-key check follows it).
- **Time ranges** are written with an en dash and a thin space (U+2009) on each side, as 07 §8.4 and S0-63 say: `{{from}} – {{to}}` (the spaces in the JSON are U+2009, not ordinary spaces). Whether a key holds the dash or takes one range written by `lib/time.ts` is still open (05 §13.3, S0-63).
- **05 §13.3's and §13.4's fixed terms win** over the boards: their keys and English are used as 05 writes them (47 rows marked "fixed"). Where a board differs, section 3 says so.
- **Apostrophes** are all straight ('). The boards mix straight and curly ones (curly on S11-Safety, S11-Settings's Help, S10-Push, S12); the draft makes them one style.
- The "From" column says where each value comes from: **board** (drawn: 416), **fixed** (05 §13.3/§13.4: 47), **doc** (named in a design doc, not drawn: 21: `common.openSettings`, `common.close`, `auth.welcome.button.a11yHint`, `onboarding.idp_data`, `trip.leavesCampus`, `trip.leavesCampus.a11y`, `tripday.live.precise`, `tripday.live.notice.title`, `tripday.live.notice.body`, `live.passenger_notice`, `requests.status.withdrawnAuto`, `publish.visibility_notice`, `pin.location_explainer`, `pin.location.approximate`, `pin.location.off`, `pin.location.servicesOff`, `trip.stops.approximate`, `tripday.actions.driverDidntCome`, `tripday.actions.startTrip`, `arrival.contestUnderReview`, `chat.composer.phoneHint`), **derived** (written by me: 39, that is 9 `_one` and 5 `_other` plural forms the boards do not draw, and `home.nextRide.driving.from`, `trip.title.from`, `trip.line.short.from`, `requests.row.asksForSeat.from`, `requests.row.invitesYou.from`, `invite.pickupLine.a11y`, `requests.sent.rideRequest.route.from`, `requests.sent.request.title.from`, `publish.review.map.from.a11y`, `publish.review.times.from`, `publish.done.summary.repeat.from`, `pin.peek.driveTime.from`, `find.results.empty.from`, `find.results.empty.to.a11y`, `find.results.empty.from.a11y`, `find.post.when.from`, `trip.stop.prospect.a11y`, `trip.request.subtitle.from`, `trip.request.dropoff.label`, `trip.request.pickup.detail.a11y`, `trip.passengers.subtitle.from`, `cancel.seat.trip.from`, `chat.header.trip.from`, `notifications.reminder.t60.body.from`, `notifications.reminder.t60.body.to.a11y`). The class is computed from each row's Source and Note columns (`tools/notes.mjs`); section 5 shows it per key.

### Placeholders: what each one holds (data, never copy)

| Placeholder | Holds | Example on the boards |
|---|---|---|
| `{{name}}` | another member's full name, in every ride context (APP-CONCEPT §2 line 44; 05 §4.3 Names, line 424; 07 §8.2 line 1146); in the console, the member's display name (06 §8.2 `UserChip`, line 461) | Karim Haddad |
| `{{driver}}` | the driver's full name, where the other member is always the driver (05 §13.3's own placeholder; S0-110 and S0-113 write "Message {{driver}}") | Karim Haddad |
| `{{shortName}}` | given name and family initial, **only** on the map chips and the StopList, spoken form included (`map.chip.*`, `trip.stop.a11y`; S0-34, 07 §9.2) | Maya K. |
| (none) | **No key takes the given name alone** (fix round 1; conflict 1). The boards' "Message Karim", "Rate Karim" and the like are drawn examples; the keys use `{{name}}` or `{{driver}}`. The one documented exception is S0-122b's message push, whose lock-screen title is the sender's first name: the server renders it (03 §3.20, line 824) and no key in these drafts holds it | |
| `{{time}}`, `{{promise}}`, `{{earliest}}`, `{{old}}`, `{{new}}`, `{{departure}}`, `{{arrival}}` | a time from `lib/time.ts` (24 h, Asia/Beirut) | 07:55 |
| `{{from}}`, `{{to}}` | the two ends of a time range | 07:39, 07:43 |
| `{{date}}` | a date from `lib/time.ts`, relative when it can be | Mon 12 Oct, Today |
| `{{day}}` | a weekday name (the long form, or the short one in a push) | Monday, Mon |
| `{{days}}` | the weekdays of a repeat | Monday |
| `{{campus}}` | `campuses.short_name` (05 P10); `tripday.status.late` gets the code on the board | CST Mar Roukoz |
| `{{campusCode}}`, `{{codes}}` | `campuses.code`, one or a list | CST; CSM, CSH, CIS |
| `{{place}}` | a pin's label (the member's own words or a named place) | Jal el Dib, by the bus stop |
| `{{area}}` | a locality from the reverse geocoder | Jal el Dib |
| `{{count}}`, `{{riders}}`, `{{seats}}`, `{{passengers}}`, `{{minutes}}`, `{{seconds}}`, `{{index}}`, `{{step}}`, `{{total}}`, `{{max}}` | numbers | 2 |
| `{{reason}}` | a moderation reason category (a key of its own, lower case in the sentence) | unsafe driving |
| `{{version}}` | a document version | 1.2 |
| `{{message}}`, `{{note}}` | a member's own text | I'll wait at the bus stop. |
| `{{screen}}` | the screen's title, for the loading announcement | Trips |
| `{{amount}}` (extras) | money from `lib/money.ts`, with "(test)" under MockWallet | $1.65 (test) |
| `{{model}}`, `{{colour}}`, `{{plate}}`, `{{car}}` (X1) | the car | Kia Picanto, Grey, B 123456 |

## 2. Banned-words check (07 §8.3, `packages/i18n/banned-words.json`)

Run with a copy of the repository's own rules: `checkCatalogue`, `loadBannedWords`, the `KEY_NAME` and `PLURAL` patterns and the `$t()` nesting rule of `tools/checks/i18n.ts`, copied line for line into `tools/i18n-rules.mjs` (fix round 1; v0 imported the repository file instead), with the patterns read from `packages/i18n/banned-words.json`. So the match is what CI would do, "fuel price" exception included. Each line below is the real output of `node tools/build.mjs` (also in `work/build-report.txt`).

**Core (`en.draft.json`, 523 keys)**
- none

v0 had 2 hits: 08 §20.8's privacy hints `pin.search_pickup_hint` and `pin.departure_hint` opened with "Tip:", which `\btips?\b` refuses. Fix round 1 took option (a), the recommended one: drop "Tip: " ("Choose a nearby corner or landmark rather than your front door. …"; the row is already titled "About this point"). Options (b) "Good to know: …" and (c) an `except` phrase such as "Tip: choose" in banned-words.json were not taken. 05 P2's chat hint (line 400: "Tip: keep the conversation in CoUSJ; …") is now a key too, `chat.composer.phoneHint`, with the same fix. 08 §20.8 (lines 1475, 1477), 05 M17 (line 786), 05 P2 (line 400) and the S6-Pin and S7-Route boards follow.

**Extras (`en.draft.extras.json`, 147 keys)**
- none

v0 had 3 hits: the X3 boards (S0-102, S0-130) call the amount a "price"; 07 §8.2 and §8.3 and 05 §13.3 (`pricing.share.label` "Your share") say "cost share" / "your share" (Law 243/2012). Fix round 1 took the recommended wording: "Share per seat" (`publish.seats.price.title`), "Your share (up to {{amount}})" (`publish.seats.price.yours`) and "Official fuel price, {{date}}" (`pricing.row.fuelPrice.source`, allowed by the exception). Keys are free (07 §8.3), so the key names keep "price".

**Console (`en.draft.console.json`, 203 keys)**
- none

v0 had 1 hit (`console.pricing.source`). The console's own CI rule (06 R-13, Semgrep) checks only "fare" and "tariff", but 07 §8.3 covers every value of the English i18n file and the console's strings are i18n keys too (06 R-12), so fix round 1 took the recommended "Official weekly fuel price · updated automatically · {{date}}".

**Legal-document text drawn on the boards** (not catalogue values; same patterns, for information)
- onboarding.charter (terms@v1), point 1: "profit"
- 08 §20.8 onboarding.charter (terms@v1), as written in 08: "taxi"

"students" and "USJ verified" appear in no value: the copy says "USJ community" and "members" throughout.

## 3. Where the canvas and the design docs disagree

Each row says which decision should win; nothing in the design docs or on the canvas was changed. The draft follows the column "Draft uses".

| # | What | Canvas says | Docs say | Should win | Draft uses |
|---|---|---|---|---|---|
| 1 | The given name alone in sentences and buttons | S0-95 "Expires at 07:10 if Karim doesn't answer."; S0-110 "Message Karim"; S0-111 and S0-121 "Karim changed Monday's trip"; S0-115 "Maya can contest within 24 h.", "Report that Karim didn't come?"; S0-116 "Rate Karim", "goes to Karim"; S0-127 "Also block Karim", "Karim isn't told who reported."; S0-131 "How was your ride with Karim?"; the console boards "Warn Karim". S0-87's Home strip ("Karim Haddad changed Tuesday's trip") and S0-78's sheet ("Get told when Karim Haddad answers") draw the full name | APP-CONCEPT §2 What others see (line 44, source 2): the full name inside ride contexts, "Maya K." only on the map chips and the stop list. 07 §8.2 (line 1146, S0-34): the given name alone is "Never". 05 §4.3 Names (line 424): the full name in notification rows and sentence copy ("Karim Haddad changed Monday's trip"). 05 M40 (line 1026): "goes to Karim Haddad", "Rate Karim Haddad". S0-110 and S0-113 write "Message {{driver}}". 06 §8.2 `UserChip` (line 461): the display name | **APP-CONCEPT §2**, which is above every design doc. The S0 entries quote the boards' example names; none records a change to the name rule (S0-122b does record its exception, the message push's lock-screen title, and nothing else). v0 let the boards win; that was wrong. The boards and 05's quotes of them (M27 line 901, M39 line 1013, M62 line 1171 "Also block <first name>") should follow | `{{name}}` or `{{driver}}` everywhere (fix round 1): 9 Core, 4 extras and 3 console keys changed |
| 2 | Names on the driver's trip-day stop rows | S0-113 (S9-Day): "Maya Khoury", "Rami Fares" on the stop rows | APP-CONCEPT §2 What others see (line 44): "Map chips and the stop list shorten the name to 'Maya K.'"; 07 §5.4, 05 P3 (S0-34) say the same | APP-CONCEPT §2 (source 2) for every row that is the stop list: "Maya K." (S0-113 records no change to the name rule). The next-stop panel carries the Verified check, which 07 §5.4 puts only on a `PersonRow`, so it may be a person row, where the full name is right; the student confirms which rows are which (fix round 1 narrowed v0's question) | (the name is data, not a key; the spoken row `trip.stop.a11y` takes `{{shortName}}`) |
| 3 | TEST MODE banner | S3-Messages (S0-67): "TEST MODE: fictitious money. No real payments." | 05 §13.3 `wallet.testMode.banner`: "...No real payment happens."; 08 §20.8 `wallet.test_mode` is a third, longer text | 05 §13.3 (a fixed term); the board and 08 should follow it | 05 §13.3 |
| 4 | Cancelled sign-in | S4-SignIn (S0-73 … S0-75, "already decided"): "Sign-in was cancelled. You can try again." | 05 §4.4 `auth.cancelled`: "Sign-in was cancelled." | No S0 decided the second sentence; the board's version says what to do next (07 §8.1, DR-12), so propose amending 05 §4.4 | the board |
| 5 | Two field errors | S7-Time (S0-101): no final full stop | 05 §4.4 (S0-101): the same words with a full stop | S0-101 either way; the student picks the punctuation | the board |
| 6 | The USJ logo's accessible name | every F2 frame: "Université Saint-Joseph de Beyrouth" | S2-Welcome's read-aloud note (S0-59): "Saint Joseph University of Beirut." | S0-75's frames are later; the student picks the language | the frames |
| 7 | The publish button | S7-Seats, S7-Published (S0-102, S0-103): "Publish"; S2-Buttons (S0-60): "Publish trip" | 07 §8.1's voice example: "Publish trip" | S0-102/S0-103; 07 §8.1's example should follow | "Publish" |
| 8 | Request a seat | S6-Detail (S0-95): "Request a seat" | 07 §5.1 and §8.1: "Request seat" (07 §12.2 lists it as open) | S0-95 | "Request a seat" |
| 9 | The seats stepper's names | S3-Forms (S0-68): "Seats, 3 of 4", "One seat fewer" | S7-Seats (S0-102), S8-Changes (S0-111): "Seats, 3", "One seat less" | the later S0-102/S0-111; but "fewer" is the grammatical word for seats, and "of 4" tells a screen reader the limit: the student picks | the later boards |
| 10 | A stop, read aloud | S1-People (S0-34): "Stop 1, about 07:34, Maya K., near Dbayeh." | 05 §13.2's example: `"trip.stop.a11y": "Stop {{index}}: {{label}}, about {{time}}"`; 07 §5.4 Accessibility (line 750): "Stop 2, about 07:41, pickup, Maya K., waiting" | S0-34 (05's line is an example of the key style); 07 §5.4 adds the stop kind and the status chip, which the student may want in the spoken row | S1-People's order, with `{{shortName}}` (fix round 1: v0 used the full-name placeholder); a prospect's nameless stop has its own key, `trip.stop.prospect.a11y` |
| 11 | The notifications question | S6-Detail, S7-Published (S0-78): two sheets, "A notification when your request is accepted or declined. You can change this in Settings." and the driver's version | 08 §20.8 `notifications.explainer` (notifications@v1): one text ending "Lock-screen texts never show names or messages.", which S0-122b (message pushes show the sender and the text) makes untrue | S0-78 and S0-122b; 08 §20.8 needs a notifications@v2 | the boards |
| 12 | Driver attestation | S4-Driver (S0-79): two tick boxes, "I hold a valid driving licence", "The car I drive is insured" | 08 §20.8 `driver.attestation` (driver_licence_insurance@v1): one sentence | S0-79; 08 needs a v2 text, as it already notes for the 18+ box | the board |
| 13 | The first-run box | S4-FirstRun (S0-78): six short charter points and a two-sentence privacy summary | 08 §20.8 `onboarding.charter` (terms@v1) and `onboarding.privacy_summary` (privacy@v2): different, longer texts | the versioned texts are 08's; S0-78 decided the box, not the words. The student re-versions them or the board shows 08's text. Point 1 says "profit" and 08's charter says "taxi" (both banned patterns) | not in the draft (section 6) |
| 14 | Delete my account | S11-Privacy (S0-126): "Settle these first", "Deleted: your profile, photo, cars, home, consents and messages.", "Reports under review are kept without your name, as the law requires." | 08 §20.8 `deletion.confirm` (keeps "money records in pseudonymous form"); S0-143 (Fri 16 Oct): deletion can always be started, M61 redrawn before B43 | S0-143: the M61 strings are provisional until the redraw | the board, marked provisional |
| 15 | Campus in in-app lines | S10-Inbox (S0-121), S8-Requests, S8-Accept: the code, "Mon 12 Oct · to CST", "at CST 07:55" | 03 §3.20: in-app trip texts name the campus by `short_name` ("to CST Mar Roukoz") | S0-121 and the later boards; 03 §3.20 should say "the code where space is tight" | the boards (`{{campusCode}}`) |
| 16 | Message button on a booked trip | S3-Messages, S3-States (S0-67, S0-70): "Message the driver" | S8-TripPage (S0-110) and 05 M26: "Message {{driver}}" | S0-110 | "Message {{driver}}" (fix round 1; v0 wrote the given name although it cited S0-110) |
| 17 | The Chats empty state | S2-Welcome (S0-59): "...when a driver accepts a request." | S10-Chats (S0-119): "...when a ride is booked." | S0-119 | S0-119 |
| 18 | Estimated arrival in a request row | S8-Requests (S0-107): "at CST 07:55" on one row and "at CST about 07:58" on the other | 07 §8.4: an estimate is a plain time, "about" only in the spoken text | 07 §8.4, unless the visible "about" on the late row was meant; the student confirms | both keys as drawn |
| 19 | Report on the trip page | S3-MapSheet, S3-Messages (S0-66, S0-67): a "Report trip" row | S8-TripPage (S0-110) draws no Report row; S0-127 puts Report in the chat's ⋯ menu and the person card | S0-110 and S0-127: the trip page has no Report row | no key (fix round 1: `trip.actions.report` dropped; the drawn row is listed as superseded copy in section 6); Report is `person.actions.report` and the chat's ⋯ menu |
| 20 | The car on the driver row and the person card (X1) | "Grey Kia Picanto" (colour first) on the driver row; "Toyota Yaris · Grey" (colour last) on the person card; Karim drives a Kia on some boards and a Toyota on others | 05 P4 only says model and colour | one order for both; the persona's car is a fixture detail | as drawn |
| 21 | The driver's cancel sheet without the wallet | S8-Changes (S0-111): "2 passengers will be told and fully refunded." | 05 M31 has the same words; but refunds exist only with the wallet (X6, S0-58 kept the refunds in X6), and for M39 S0-115 gave a Core text without the refund | S0-58's split (index lines 15 and 1363: "the refunds stay X6") and S0-115's pattern: a Core text and the refund sentence only with X6. 05 M31's driver line (line 940, "notified and fully refunded") should say so | Core `cancel.trip.notice` "{{count}} passengers will be told."; X6 `cancel.trip.noticeRefund` with the board's words (fix round 1) |
| 22 | Faculty on first run's "About you" page | S4-FirstRun (S0-141): Faculty and Campus dropdowns, Continue grey until both are set | APP-CONCEPT §2 What others see (line 44): faculty is optional and "never asked at sign-up" | APP-CONCEPT §2 (source 2). The page may stay for the campus, but the faculty must stay optional there (Continue must not wait for it), or leave the page; the student decides | the labels only (`onboarding.aboutYou.title`, `profile.edit.field.faculty`); no "(optional)" text is invented |
| 23 | The location pre-prompt on M17 | not drawn | 05 §10.1 (line 1503): "Use your location to centre the map? We use it once to place the pin. Nothing is saved until you confirm a point."; 08 §20.8 `location.pin_explainer` (location_pin@v1, line 1474): a different text | 08's versioned text: 05 §10.1 records the consent with its version (`record_consent('location_pin', v, true)`, line 1504), so the words shown must be the versioned ones. 05 §10.1 should point to 08 instead of quoting. The key is renamed into M17's namespace (05 §5): 08 §20.8 renames `location.pin_explainer` to `pin.location_explainer` (the version id stays) | 08's text as `pin.location_explainer` (fix round 1) |
| 24 | The publish visibility notice | not drawn | 08 §20.8 `publish.visibility_notice` (line 1478): "Your route, your departure pin and the stops are visible to signed-in USJ members searching…" | S0-95 (later): before acceptance searchers see the other riders' stops only as shifted approximate areas, so "the stops are visible" overstates it; 08 should reword (for example "the approximate stop areas") | 08's text, flagged (fix round 1) |
| 25 | M08's namespace | — | 05 M08 Route line (line 681): ns `profile.driver`; S0-81 (index line 1386; 05 line 680) moved the route to `app/(app)/driver.tsx`, "no longer under Profile", without naming a new namespace | the written namespace until the student renames it (for example `driver`, which would match 08 §20.8's `driver.attestation`) | `profile.driver.*` (fix round 1; v0 used `driver.attest.*`) |
| 26 | Key prefixes of 07 §8.2 against 05 §5's screen namespaces | — | 07 §8.2's bracketed prefixes (`request.*`, `invite.*`, `passengerRequest.*`, lines 1137 to 1139) vs 05 §5: M24 `find.post` (line 866), M27 `trip.request` (line 902), M13 `requests` (line 743) | 05 §5 with S0-156 (Sun 18 Oct 2026, the latest) for a screen's own keys; 07 §8.2's prefixes stay for shared vocabulary (`invite.pickupLine`, `promise.*`, `money.*`). 07 §8.2's header should say so | the screens' namespaces (fix round 1) |
| 27 | M31's namespace | — | 05 M31 Route line (line 936): ns `trip.cancel`; 05 §13.3 (S0-67, later): the passenger's M31 keys are `cancel.seat.*` | 05 §13.3's fixed keys; M31's Route line should read `cancel` | `cancel.seat.*` (fixed) and `cancel.trip.*` beside them |
| 28 | Where the draft lives | — | 07 §12.1 D11 (line 1353): "All Core strings in `packages/i18n/en.json` draft form"; 05 §13.2 CI as built (S0-156, `tools/checks/i18n.ts`): a catalogue key no app uses fails the check | both cannot hold before the screens are built. Proposed: the drafts live in `docs/design/copy/` and move into `en.json` key by key; D11's output line is amended, or the student accepts the deviation in the UD-READY record | `docs/design/copy/` (proposed) |

### Sensitive texts for the student's review (07 §12.1 D11)

D11 asks the student to review the consent, the cost share, the Emergency footer and TEST MODE. In these drafts they are: `live.disclosure` (Core, 08 §20.8's text word for word) and `live.consent.title`, with the other 08 §20.8 texts now keyed (`pin.location_explainer`, `live.passenger_notice`, `publish.visibility_notice`, `onboarding.idp_data`); the cost-share keys `money.perSeat`, `publish.seats.price.*`, `pricing.*` (X3; three values reworded in fix round 1 to drop "price"); `emergency.footer` "CoUSJ does not monitor trips. In danger, call {{number}}." (X5); `wallet.testMode.banner`, `wallet.testMode.badge`, `wallet.testMode.short` (X6).

## 4. Gaps: what the boards do not draw (the student decides)

**Added in fix round 1 from the design docs (marked "doc").** The Core texts the checker found missing are now keys: 08 §20.8's `pin.location_explainer` (line 1474, renamed from `location.pin_explainer`), `live.passenger_notice` (line 1481), `publish.visibility_notice` (line 1478) and `onboarding.idp_data` (line 1470); 05 §10.1's permission texts (lines 1503-1506: `pin.location.approximate`, `pin.location.off`, `pin.location.servicesOff`, with `common.openSettings` and `common.close`); 05 §10.4's (lines 1525, 1532-1533: `tripday.live.precise`, `tripday.live.notice.title`, `tripday.live.notice.body`); the two texts 05 §19.2's Maestro flows assert (`requests.status.withdrawnAuto` for req-02, `arrival.contestUnderReview` for arr-02); 05 P2's phone-number hint (`chat.composer.phoneHint`); S0-95's prospect stop (`trip.stops.approximate`, `trip.stop.prospect.a11y`); the spoken forms of the time ranges outside the `TripCard` (07 §9.2: `invite.pickupLine.a11y`, `trip.request.pickup.detail.a11y`, `notifications.reminder.t60.body.a11y`, `find.results.empty.a11y`; `trips.row.pickup` is read with `trip.pickupRange.a11y`, the same words); in the console, 06 §9.5's "No completed trip yet" and "Not given" and 06 §8.2's "Deleted member".

**Added in fix round 2 from the design docs.** 05's from-campus line `trip.leavesCampus` "Leaves {{campusCode}} {{time}}" (05:857 M23, 05:886 M26, 05:977 M36) and its spoken form `trip.leavesCampus.a11y` "Leaves {{campus}} at {{time}}" (05:860); `requests.status.withdrawnAuto` now carries 05:750's whole text, "Withdrawn automatically: another request was accepted"; in the console, 06 §9.5's account statuses (active, suspended until …, banned, deleting, deleted) and the Identity fields account status, last sign-in and e-mail (line 638).

**Core texts the docs give in English that are still not keys** (the next pass adds them; each is a doc row, nothing to invent):
- **Errors** (05 §4.4, lines 428-474). Only four are keyed (`errors.not_eligible`, `errors.auth.cancelled`, `errors.promise_impossible`, `errors.horizon_exceeded.min_lead`). Still to add, with 05's English: `auth.session_expired`, `driver_attestation_required`, `horizon_exceeded`, `booking_conflict`, `pin_off_road`, `pin_out_of_area`, `invalid_input` (`seats_below_booked`, `own_trip`), `invalid_state` (started; no longer open; already recorded; `read_only`), `not_found`, `trip_full` / `seat_unavailable`, `too_late`, `duplicate_request`, `rate_limited` (pending requests; any; export), `too_early`, `network` / `timeout`, `edge_blocked`, `unknown` (and the X4 and X6 ones for the extras file). CLAUDE.md asks for an `errors.<code>` string for every code.
- **S-STALE** (05 §4.1, line 391): "This trip changed while you were looking. Here is the latest version."
- **M68** (05 line 1196): "This page isn't available. It may have been cancelled or you may not have access." and **Go to Home**.
- **M60** (05 line 1159): "Preparing your file. We'll notify you." and **Save or share**.
- **M62b** (05 line 1173): the report statuses Received · Under review · Closed.
- **M41's no-show contests** (05 line 1033): "I was there", "The driver didn't come or didn't wait", "App or GPS problem", "Other"; the driver's "I came", "The passenger wasn't at the pickup".
- **M31's late driver cancel** (05 line 940): "This counts as a late cancellation on your record." and the reasons Car problem · Illness · Emergency · Schedule change · Other.

**What the boards do not draw and the docs do not word either:**
- **States.** Loading, error and offline are drawn for Trips, the trip page, Home and sign-in only; empty states for Trips, Chats, Results, Find passengers and the inbox. The other screens' error and empty states are not drawn. M13's empty line comes from S2-Welcome (S0-59), not redrawn on S8-Requests.
- **Screens with no drawn copy:** M63b (blocked members), M66b (About and credits: only the Settings row), the read-only chat, the passenger's view of a cancelled trip (M60, M62b and M68 have doc text, above).
- **Missing variants:** the from-campus forms of the request and invite effect lines (`requests.row.effect`, `requests.row.effectEstimate`, `request.detail.effect`), of M27's drop-off detail (`trip.request.pickup.detail`; the label `trip.request.dropoff.label` is keyed), of M28's request row (`trip.passengers.row.area`) and of M40's arrival line (`arrival.arrivedAt`): to-campus only as drawn, and no doc words a from form (fix round 2; the other from forms are keyed, section 1 Directions); History rows other than "Accepted your request" (declined, expired); trip statuses beyond Confirmed, Open, Cancelled by driver, Completed; the cancel sheet more than 2 h before departure; the passenger's late-arrival line at wrap-up; Navigate's option for one stop or for three or four ("Both stops" fits two); Block with no shared trip or several; the faculty placeholder on About you (and its optional status, conflict 22); Settings states other than "On" and "While using the app".
- **Buttons named in 05 but not drawn:** Start trip and Driver didn't come (keys included, marked "doc"), Arrived and I've arrived (05 §13.3's fixed terms, keys included, marked "fixed"), and the quick replies "I'm at the pickup point" (driver), "10 min late" and "I'm in the car" (05 §13.4, marked "fixed"); the live-location states of 05 §13.3 ("Last position …", "Live location not shared for this trip", "Sharing ended") are not drawn either.
- **Accessible names not drawn:** the group chat's send button (X7, S12-Comforts: an icon with no name; the 1:1 chat's "Send" would do), the Trips and Chats badge readings (only "Requests, {{count}} to answer" is given), the chat's sent and read marks, a chat row's unread count, a changed value struck through on M32 (strikethrough is not read aloud, so it needs a "was … now …" text). The from-campus trip card's name is keyed now (`trip.leavesCampus.a11y`, 05:860; fix round 2).
- **Open in 05 §13.3:** the key of the card's "Pickup" label (proposed `trip.pickupLabel`) and of the spoken "arrives by 07:55" (proposed `trip.arrivesBy.a11y`); the chevron's name ("Show more" drawn, 05 also has "Expand details"); the back button's name ("Back" drawn, 05 §3.3 says the destination's title).
- **Where pushes live:** the four push strings are rendered by the server (03 §3.20, `notifications.push.<event>.title`); whether they belong in `packages/i18n/en.json` or a server-side catalogue is open.
- **Profile in a Core-only build:** every row under "Your rides" is an extra (My cars X1, Ratings X4, Wallet X6), so the group is empty until an extra is on.
- **The 08 §20.8 texts as keys:** the draft holds `live.disclosure`, `live.passenger_notice`, `pin.search_pickup_hint`, `pin.departure_hint`, `publish.visibility_notice`, `onboarding.age_18` and `onboarding.idp_data` under 08's names, and `pin.location_explainer` under M17's namespace (conflict 23), because 08 calls them versioned i18n keys; the charter and privacy summary are left out (section 6) because banned-words.json says legal documents are not i18n values. `driver.attestation`, `notifications.explainer`, `photo.explainer`, `wallet.test_mode` and `deletion.confirm` are replaced by the boards' texts (conflicts 3, 11, 12, 14; for `photo.explainer` see the note on `profile.photo.hint`). The student settles which of these are catalogue values.
- **The Impact page (X3)** has no screen ID or namespace in 05 (M15's line 764 opens "the Impact page"); its keys are `profile.impact.*`, under M15's namespace.
- **Namespaces no doc names** (section 1): `block`, `help`, `legal`, `map`, `sheet`, `states`, `tabs`. The student confirms them or names others.

## 5. Core keys by screen (`en.draft.json`)

The JSON file is sorted by key; this table follows the screens.

### shared words and controls

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `common.back.a11y` | Back | every page and map screen |  | S3-Shell F5-F7; every board | board | Accessible name of the back button (arrow on Android, chevron on iPhone). 05 §3.3 also says "the destination's title as its accessible label"; open with AppTopBar (S0-62). |
| `common.cancel` | Cancel | M28, M29, M39, M63 |  | S7-Find F3, S8-Accept F3, S9-NoShow F0-F1, S11-Safety F7 | board | The dismiss button of a confirmation sheet. |
| `common.next` | Next | M16, M19 |  | S7-Route F0, S7-Time F0, S7-Seats F0 | board |  |
| `common.done` | Done | M21 |  | S7-Published F0 | board |  |
| `common.continue` | Continue | M06, first-run About you |  | S4-FirstRun F0-F3 | board |  |
| `common.save` | Save | M44 |  | S11-Profile F2 | board |  |
| `common.send` | Send | M41 |  | S9-Arrival F2 | board |  |
| `common.tryAgain` | Try again | M10, M12 (S-ERR) |  | S4-Blocked F1, S3-States F2-F3 | board |  |
| `common.getHelp` | Get help | M12 (S-ERR) |  | S3-States F2 | board |  |
| `common.help` | Help | M02, M10 |  | S4-SignIn F0, S4-Blocked F2 | board |  |
| `common.helpAndContact` | Help & contact | M09, M15 |  | S4-Blocked F3, S11-Profile F0 | board |  |
| `common.signOut` | Sign out | M06, M09, M15 |  | S4-FirstRun F0, S4-Blocked F3, S11-Profile F0 | board |  |
| `common.gotIt` | Got it | M11 How CoUSJ works, M17, M16 |  | S5-States F0, S6-Pin F0, S7-Route F2 | board |  |
| `common.notNow` | Not now | M07 sheets, M38 |  | S6-Detail F5, S7-Published F1-F3 | board |  |
| `common.openSettings` | Open settings | S-PERM (M17, M36, M64), M59 |  | 05 §4.1 S-PERM, §10.1 | doc | Not drawn as its own button; the M59 rows draw it inside a line ("On · Open settings"). Fix round 1. |
| `common.close` | Close | S-PERM sheet (M17) |  | 05 §10.1 | doc | Not drawn. Fix round 1. |
| `common.review` | Review | M26 |  | S3-Messages F4 | fixed | fixed 05 §13.3 (S0-67). |
| `common.verified` | Verified | M23, M26, M35, every person row |  | S8-TripPage F2; S1-People (the check's spoken name) | fixed | fixed 05 §13.3: the row check's accessible name and the person card's "✓ Verified" (the check is an icon). |
| `common.direction.to` | To {{campus}} | M12, M20 | {{campus}} | S3-Lists F0, S8-Trips F0, S7-Seats F1 | fixed | fixed 05 §13.3. |
| `common.direction.from` | From {{campus}} | M12 | {{campus}} | S3-Lists F0, S8-Trips F0 | fixed | fixed 05 §13.3. |
| `common.timeAbout.a11y` | about {{time}} | every estimate | {{time}} | 05 §13.3 | fixed | fixed 05 §13.3; not drawn (spoken form of a single estimate). |
| `common.day.today` | Today | M11, M22, M16, M42, M43 |  | S5-NextRide F0, S3-Forms F0, S10-Conversation F0, S10-Inbox F0 | board | Relative day (07 §8.4); also the day chip and the Today section header. |
| `common.day.tomorrow` | Tomorrow | M22, M16 |  | S3-Forms F0, S6-WhereTo F2, S7-Route F0 | board |  |
| `common.day.yesterday` | Yesterday | M14, M42, M43 |  | S10-Chats F0, S10-Conversation F0, S10-Inbox F0 | board |  |
| `common.charCount` | {{count}} / {{max}} | M24, M27, M41 | {{count}} {{max}} | S6-Detail F2, S6-Post F0, S9-Arrival F2 | board | The note field's counter ("0 / 200", "0 / 500"). |
| `common.everyWeek` | Every week | M22, M16 |  | S6-WhereTo F2, S3-Forms F0, S7-Route F0, S7-Time F0 | board | The repeat switch (S0-90, S0-101). |
| `common.findRide` | Find a ride | M12, M13, M14 empty states |  | S8-Trips F2, S10-Chats F2, S2-Welcome (empty states) | board |  |
| `common.usjLogo.a11y` | Université Saint-Joseph de Beyrouth | M01, M02, M03, M10 |  | S4-SignIn F0-F9, S4-Blocked F0-F2 | board | The full USJ logo's accessible name as drawn (alt). The S2-Welcome read-aloud note gives "Saint Joseph University of Beirut." instead: the student picks one. |
| `common.loading.a11y` | Loading {{screen}} | every list screen (S-LOAD) | {{screen}} | S3-States F4 ("Loading Trips") | board | 05 §4.1 S-LOAD: one announcement "Loading <screen title>". |
| `states.offline.banner` | You're offline. Showing what was last loaded (updated {{time}}). | M11, M12, M26 (S-OFF) | {{time}} | S3-States F0-F1, S5-States F2 | board | 05 §4.1 S-OFF (S0-70). |
| `states.offline.short` | You're offline. | M02 |  | S4-SignIn F9 | board |  |
| `states.refreshFailed` | Couldn't refresh. | M12 (S-ERR over earlier data) |  | S3-States F3 | board | S0-71; "Try again" at the strip's end. |

### tab bar, bell, map and sheet chrome

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `tabs.home` | Home | tab bar |  | S3-Shell F0-F3; every tab screen | board |  |
| `tabs.trips` | Trips | tab bar |  | S3-Shell F0-F3 | board |  |
| `tabs.requests` | Requests | tab bar |  | S3-Shell F0-F3 | board |  |
| `tabs.chats` | Chats | tab bar |  | S3-Shell F0-F3 | board |  |
| `tabs.profile` | Profile | tab bar |  | S3-Shell F0-F3 | board |  |
| `tabs.a11y` | Main | tab bar |  | S3-Shell F0 (nav aria-label) | board | The tab bar's landmark name. |
| `tabs.requests.badge.a11y` | Requests, {{count}} to answer | tab bar | {{count}} | S3-Shell note; 05 §3.3 | board | The only badge reading the boards and 05 give; the Trips and Chats badge readings are not drawn. |
| `notifications.bell.a11y` | Notifications | M12, M13, M14, M15 |  | S3-Lists F0, S8-Requests F0, S10-Chats F0, S11-Profile F0 | board |  |
| `notifications.bell.unread.a11y` | Notifications, {{count}} unread | M11 to M15 (the bell in each tab header) | {{count}} | S3-Shell F4, S5-Card F0 | board | Bell with the red count badge (S0-62); drawn on M11, the same bell as notifications.bell.a11y on every tab. |
| `map.controls.zoomIn.a11y` | Zoom in | M17, M23, M26, M28, M36 |  | S3-MapSheet F0, S6-Pin F0 | board |  |
| `map.controls.zoomOut.a11y` | Zoom out | M17, M23, M26, M28, M36 |  | S3-MapSheet F0, S6-Pin F0 | board |  |
| `map.controls.fitRoute.a11y` | Show the whole route | M26, M36 |  | S3-MapSheet F0 | board |  |
| `map.controls.myLocation.a11y` | My location | M26, M36 |  | S3-MapSheet F0 | board |  |
| `map.unavailable` | Map unavailable | M11 |  | S5-States F4 | board |  |
| `map.chip.you` | You · {{time}} | map chips (M26, M36) | {{time}} | S2-Map (chips), S1-People | board |  |
| `map.chip.driver` | {{shortName}} · {{minutes}} min | map chips (M36 live car) | {{shortName}} {{minutes}} | S2-Map ("Karim H. · 3 min") | board | The live car's chip: the driver's short name and the minutes to your pickup. |
| `map.chip.minutes` | {{minutes}} min | map chips (M36) | {{minutes}} | S2-Map ("3 min") | board | The same chip when space is tight. |
| `map.chip.rider` | {{shortName}} · {{time}} | map chips after booking (M26, M36) | {{shortName}} {{time}} | S1-People ("Maya K. · 07:34") | board |  |
| `map.chip.campusBy` | {{campusCode}} by {{time}} | map chips (M26, M36) | {{campusCode}} {{time}} | S1-People ("CST by 07:55"); 07 §8.2 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `map.chip.campusCluster` | {{count}} campuses | M11 map | {{count}} | S2-Map ("3 campuses") | board | A cluster is always 2 or more, so no _one form; add one if French needs it. |
| `map.chip.campusClusterList` | {{count}} campuses · {{codes}} | M11 map | {{count}} {{codes}} | S2-Map ("3 campuses · CSM, CSH, CIS") | board |  |
| `map.chip.near` | Near {{area}} | M26, M28 (approximate stops) | {{area}} | S6-Detail F0-F5 | board | The badge on another rider's approximate stop area (S0-95). |
| `sheet.expand.a11y` | Show more | M17, M23, M26, M28, M36 |  | S3-MapSheet F0, S6-* frames | board | S3-MapSheet note: 05 also names it "Expand details"; open. |
| `sheet.collapse.a11y` | Show less | M17, M23, M26, M28, M36 |  | S3-MapSheet F1 | board | S3-MapSheet note: 05 also names it "Collapse details"; open. |

### M01, M03, M10: launch

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `boot.starting` | Starting… | M01 |  | S4-SignIn F7 | board |  |
| `update.required.message` | Update CoUSJ to continue. | M10 |  | S4-Blocked F0 | board | Namespace update (05 M10); was boot.updateRequired.message. |
| `update.required.action` | Update | M10 |  | S4-Blocked F0 | board |  |
| `update.maintenance.message` | CoUSJ is under maintenance until {{time}}. | M10 | {{time}} | S4-Blocked F1 | board |  |
| `boot.unreachable.message` | We can't reach CoUSJ right now. | M01 |  | S4-Blocked F2 | board |  |

### M02, M03: sign-in

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `auth.welcome.headline` | Carpool with the USJ community | M02 |  | S4-SignIn F0 | board |  |
| `auth.welcome.button` | Sign in with your USJ account | M02 |  | S4-SignIn F0 | board |  |
| `auth.welcome.button.a11yHint` | Opens your browser | M02 |  | 05 M02 A11y; 07 §12.2 M02 (S0-75); S2-Welcome read-aloud note | doc | Not drawn as text: the button's accessibility hint (so it counts as "doc"). |
| `auth.welcome.membersOnly` | Only USJ members can see and offer rides. | M02 |  | S4-SignIn F0 | board |  |
| `auth.welcome.offline.reason` | Sign-in needs an internet connection. | M02 |  | S4-SignIn F9 | board |  |
| `auth.callback.signingIn` | Signing you in… | M03 |  | S4-SignIn F2 | board |  |
| `legal.privacyNotice.title` | Privacy notice | M02, M06, M58, M64, M66 |  | S4-SignIn F0, S4-FirstRun F0, S11-Privacy F0, S11-Settings F0 | board |  |
| `legal.charter.title` | Community charter | M02, M06, M15, M59 |  | S4-SignIn F0, S4-FirstRun F0, S11-Profile F0, S11-Privacy F4 | board |  |
| `legal.viewer.version` | Version {{version}} · published {{date}} | M66 | {{version}} {{date}} | S11-Settings F4 | board |  |
| `errors.not_eligible` | This account can't use CoUSJ. | M02 |  | S4-SignIn F4 | board | 05 §4.4 (S0-76). |
| `errors.auth.cancelled` | Sign-in was cancelled. You can try again. | M02 |  | S4-SignIn F8 | board | Board text; 05 §4.4 has only "Sign-in was cancelled." |

### M06 and About you: first run

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `onboarding.charter.title` | Before you start | M06 |  | S4-FirstRun F0 | board |  |
| `onboarding.charter.intro` | Please review the terms and conditions below before you continue. | M06 |  | S4-FirstRun F0 | board |  |
| `onboarding.charter.terms.title` | Terms and conditions | M06 |  | S4-FirstRun F0 (box title and region name) | board |  |
| `onboarding.charter.acceptTerms` | I accept the terms and conditions | M06 |  | S4-FirstRun F0 | board |  |
| `onboarding.age_18` | I'm 18 or older | M06 |  | S4-FirstRun F0 | board | Key from 08 §20.8 (age_18_plus@v1); S0-78 made it this tick box and 08 leaves its v2 text open. |
| `onboarding.idp_data` | From your USJ Microsoft account we receive: your name, your USJ e-mail address, your directory identifiers, and your affiliation if USJ provides it (never shown in the app; kept only for anonymous statistics). We do not receive your password. | M06 |  | 08 §20.8 (line 1470) | doc | Key and text from 08 §20.8 ("first run"). Not drawn: S0-78's one first-run page has no place for it outside the terms box; the student decides where it shows (in the box after the privacy summary is the nearest fit). Fix round 1. |
| `onboarding.aboutYou.title` | About you | first run, About you (S0-141) |  | S4-FirstRun F2 | board | S0-141 waits for both fields; APP-CONCEPT §2 says faculty is optional and never asked at sign-up: conflict 22. |
| `profile.edit.field.faculty` | Faculty | About you, M44 |  | S4-FirstRun F2, S11-Profile F2 | board |  |
| `profile.edit.field.campus` | Campus | About you, M44 |  | S4-FirstRun F2, S11-Profile F2 | board |  |
| `profile.edit.field.campus.placeholder` | Choose your campus | About you |  | S4-FirstRun F2 | board |  |

### M08: driver attestation

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `profile.driver.title` | Before you drive | M08 |  | S4-Driver F0 | board | Namespace profile.driver, as 05 M08's Route line writes it (was driver.attest.*). S0-81 moved the route out of Profile without naming a new namespace: conflict 25. |
| `profile.driver.intro` | Confirm both to offer rides. You only do this once. | M08 |  | S4-Driver F0 | board |  |
| `profile.driver.licence` | I hold a valid driving licence | M08 |  | S4-Driver F0 | board |  |
| `profile.driver.insurance` | The car I drive is insured | M08 |  | S4-Driver F0 | board |  |
| `profile.driver.noDocuments` | We don't collect documents. False statements can lead to suspension. | M08 |  | S4-Driver F0 | board |  |
| `profile.driver.position` | When you drive, your booked passengers see your position from Start trip until the trip ends. | M08 |  | S4-Driver F0 | board |  |
| `profile.driver.confirm` | Confirm | M08 |  | S4-Driver F0 | board |  |

### M09: suspended or closed

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `restricted.suspended.title` | Account suspended | M09 |  | S4-Blocked F3 | board |  |
| `restricted.suspended.detail` | Until {{date}} · Reason: {{reason}} | M09 | {{date}} {{reason}} | S4-Blocked F3 | board |  |
| `restricted.closed.title` | Account closed | M09 |  | S4-Blocked F4 | board |  |
| `restricted.closed.detail` | Reason: {{reason}} | M09 | {{reason}} | S4-Blocked F4 | board |  |
| `restricted.reason.unsafeDriving` | unsafe driving | M09 |  | S4-Blocked F3 | board | Only two reason categories are drawn; the full list should follow the report categories (M62). |
| `restricted.reason.harassment` | harassment | M09 |  | S4-Blocked F4 | board |  |
| `restricted.tripsCancelled` | Upcoming trips and bookings were cancelled. | M09 |  | S4-Blocked F3 | board |  |
| `privacy.row.downloadData` | Download my data | M09, M58 |  | S4-Blocked F3, S11-Privacy F0 | board | Was account.downloadData: "account" is no namespace in 05; M58's is privacy. |
| `privacy.row.deleteAccount` | Delete my account | M09, M58, M61 |  | S4-Blocked F3, S11-Privacy F0, F2 | board |  |

### M11: Home

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `home.whereTo.title` | Where to? | M11 |  | S5-Card F0 | fixed | fixed 05 §13.3. |
| `home.offerRide` | Offer a ride | M11 |  | S5-Card F0 | fixed | fixed 05 §13.3. |
| `home.nextRide.driving.to` | {{date}} · Driving to {{campus}} | M11 | {{date}} {{campus}} | S5-NextRide F1, S5-Attention F1 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `home.nextRide.driving.from` | {{date}} · Driving from {{campus}} | M11 | {{date}} {{campus}} | derived from home.nextRide.driving.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `home.nextRide.leaves` | Leaves | M11 |  | S5-NextRide F1 | board | The small label over the departure time, beside "Arrives by". |
| `home.nextRide.occupancy` | $t(trips.row.passengers, {"count": {{passengers}}}) · $t(trip.occupancy.seatsLeft, {"count": {{seats}}}) | M11 | {{passengers}} {{seats}} | S5-NextRide F1 ("2 passengers · 1 seat left") | board | Two counts: i18next nesting, so each part has its own plural. |
| `home.nextRide.openTripDay` | Open trip day | M11 |  | S5-NextRide F0, S5-Attention F0 | board |  |
| `home.attention.tripChanged` | {{driver}} changed {{day}}'s trip | M11 | {{driver}} {{day}} | S5-Attention F0 | board | The driver's full name, as on the board ("Karim Haddad changed Tuesday's trip"); the inbox (notifications.trip.edited.title) and M32 (trip.changes.title) use the same placeholder (fix round 1). |
| `home.attention.requestsToAnswer_one` | {{count}} request to answer | M11 | {{count}} | S5-Attention F1 | derived | derived (the boards draw the plural only). |
| `home.attention.requestsToAnswer_other` | {{count}} requests to answer | M11 | {{count}} | S5-Attention F1 | board |  |
| `home.howItWorks.title` | How CoUSJ works | M11 (shown once, S0-88) |  | S5-States F0 (also the sheet's accessible name) | board |  |
| `home.howItWorks.step1.title` | Find or offer | M11 |  | S5-States F0 | board |  |
| `home.howItWorks.step1.body` | Choose your campus to see the drivers already going there, or offer the trip you make. | M11 |  | S5-States F0 | board |  |
| `home.howItWorks.step2.title` | Request or invite | M11 |  | S5-States F0 | board |  |
| `home.howItWorks.step2.body` | Ask for a seat, or invite a passenger whose request matches your trip. Unanswered requests and invites expire on their own before departure. | M11 |  | S5-States F0 | board |  |
| `home.howItWorks.step3.title` | Ride together | M11 |  | S5-States F0 | board |  |
| `home.howItWorks.step3.body` | Meet at the pickup point and ride to campus together. | M11 |  | S5-States F0 | board | As drawn. It names the to-campus direction only; v1 has from-campus trips too (APP-CONCEPT §2, S0-30), so the student may prefer a wording for both (flagged in fix round 1, not changed: no source words it). |

### the trip card and its lines (07 §5.5)

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trip.title.to` | {{date}} · To {{campus}} | M11, M26, M28, M30, M36 | {{date}} {{campus}} | S5-NextRide F0, S6-Detail F0, S8-TripPage F0, S3-Messages F4 | board | The card's and the sheet's title line; {{date}} may be "Today". |
| `trip.title.from` | {{date}} · From {{campus}} | M11, M26, M36 | {{date}} {{campus}} | derived from trip.title.to | derived | derived: the from-campus title is not drawn. |
| `trip.leavesCampus` | Leaves {{campusCode}} {{time}} | M23 (TripCard), M26, M36 (peek) | {{campusCode}} {{time}} | 05 M23 (line 857), M26 (line 886), M36 (line 977) | doc | From a campus, in place of the TripCard's first line and on the peek: "Leaves CST 17:30" (05:857, 05:886 "the driver and every from-campus viewer", 05:977). 05:886 leaves the line's final form to draw with its screens. Not drawn. Fix round 2. |
| `trip.leavesCampus.a11y` | Leaves {{campus}} at {{time}} | M23, M26, M36 | {{campus}} {{time}} | 05 M23 A11y (line 860) | doc | The spoken form as 05:860 words it ("Leaves CST Mar Roukoz at 17:30"). Not drawn. Fix round 2. |
| `trip.line.short.to` | {{date}} · to {{campusCode}} | M29, M43 | {{date}} {{campusCode}} | S8-Accept F0, S10-Inbox F0 | board | Secondary line with the campus code, lower-case "to" (03 §3.20 says in-app texts name the campus by short name: see notes). |
| `trip.line.short.from` | {{date}} · from {{campusCode}} | M29, M43 | {{date}} {{campusCode}} | derived from trip.line.short.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `trip.pickupLabel` | Pickup | M11, M23, M26, M36 (TripCard, peek) |  | S3-ArrivalFit, S6-Results F0, S3-MapSheet F0 | board | The small label over the range (S0-65); 05 §13.3 leaves its key open: this name is a proposal. |
| `trip.arrivesBy` | Arrives by | M11, M23, M26, M36 |  | S3-ArrivalFit, S6-Results F0 | fixed | fixed 05 §13.3 (S0-64). To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.arrivesBy.a11y` | arrives by {{time}} | M11, M23, M26, M36 | {{time}} | S3-CardArrival note ("Read aloud as one phrase") | board | 05 §13.3 says the spoken end has no key yet: this name is a proposal. To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.pickupRange` | {{from}} – {{to}} pickup | none drawn since S0-66 | {{from}} {{to}} | 05 §13.3 | fixed | fixed 05 §13.3; no board draws it as is since S0-66 (kept for the open M36-after-pickup and driver peek lines). |
| `trip.pickupRange.a11y` | Pickup between {{from}} and {{to}} | M11, M23, M26, M36 | {{from}} {{to}} | S2-Cards read-aloud note; 05 §13.3 | fixed | fixed 05 §13.3. To-campus only: the pickup range is a to-campus line (07 §8.2); from a campus the line is trip.leavesCampus (05:886: "every from-campus viewer") (fix round 2). |
| `trip.promiseBy` | by {{time}} | map chips (M28), M36 after pickup | {{time}} | S7-Find F0 (map chips "by 07:55") | fixed | fixed 05 §13.3. To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.seatsLeftShort` | {{count}} left | M23, M26, M36 (seats chip) | {{count}} | S3-ArrivalFit, S6-Results F0 | fixed | fixed 05 §13.3; same words for one and many, so no plural forms. |
| `trip.card.promiseRisk` | Might be tight for the driver's promise | M23 |  | S6-Results F0 | board | The amber footer of a card whose promise is at risk. To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.card.driver.verified.a11y_one` | {{name}}, Verified, {{count}} seat left | M23, M26 | {{name}} {{count}} | S1-People and S2-Cards read-aloud notes | derived | derived (the boards read "2 seats left"). |
| `trip.card.driver.verified.a11y_other` | {{name}}, Verified, {{count}} seats left | M23, M26 | {{name}} {{count}} | S1-People and S2-Cards read-aloud notes ("Karim Haddad, Verified, 2 seats left.") | board |  |
| `trip.card.driver.a11y_one` | {{name}}, {{count}} seat left | M23, M26 | {{name}} {{count}} | S1-People read-aloud note ("Rami Khalil, 1 seat left.") | board | The row of a member without the mark: nothing said in its place (S0-35). |
| `trip.card.driver.a11y_other` | {{name}}, {{count}} seats left | M23, M26 | {{name}} {{count}} | S1-People read-aloud note | derived | derived. |
| `person.open.a11yHint` | Opens the person card | M23, M26 (driver row) |  | S1-People read-aloud note | board |  |
| `tripday.status.notStarted` | Ride hasn't started yet | M11, M26, M36 |  | S5-NextRide F0, S2-Cards | fixed | fixed 05 §13.3. |
| `tripday.status.live` | On the way · live | M11, M26, M36 |  | S9-Day F3, S9-Arrival F1 | fixed | fixed 05 §13.3. |
| `tripday.status.late` | Running late · at {{campus}} about {{time}} | M11, M26, M36 | {{campus}} {{time}} | S2-Cards ("Running late · at CST about 08:01") | fixed | fixed 05 §13.3; the board passes the campus code in {{campus}}. To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `tripday.live.stale` | Last position {{minutes}} min ago | M36 | {{minutes}} | 05 §13.3 | fixed | fixed 05 §13.3; not drawn. |
| `tripday.live.staleSeconds` | Last position {{seconds}} s ago | M36 | {{seconds}} | 05 §13.3 | fixed | fixed 05 §13.3; not drawn. |
| `tripday.live.notShared` | Live location not shared for this trip | M36 |  | 05 §13.3 | fixed | fixed 05 §13.3; not drawn. |
| `tripday.live.ended` | Sharing ended | M36 |  | 05 §13.3 | fixed | fixed 05 §13.3; not drawn. |
| `tripday.live.endedTimeLimit` | Sharing ended (time limit) | M36 |  | 05 §13.3 | fixed | fixed 05 §13.3; not drawn. |
| `tripday.live.precise` | Turn on precise location to share | M36 (driver, at Start trip) |  | 05 §10.4 | doc | When the phone refuses precise location; with a retry (common.tryAgain). Not drawn. Fix round 1. |
| `tripday.live.notice.title` | Sharing your location with your passengers | Android foreground-service notification (driver) |  | 05 §10.4 | doc | The live task's notification title (05 §10.4 notificationTitle). Not drawn. Fix round 1. |
| `tripday.live.notice.body` | Until the end of the trip (2 h max). Tap to open CoUSJ. | Android foreground-service notification (driver) |  | 05 §10.4 | doc | The notification's body (notificationBody). Not drawn. Fix round 1. |
| `live.passenger_notice` | The driver's position is shown to you only for this trip. Don't record or share it. | M36 (passenger, first live map) |  | 08 §20.8 (line 1481) | doc | Key and text from 08 §20.8; the first segment live is the live-location feature (05 M38's namespace live.consent). Not drawn. Fix round 1. |

### M12: Trips

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trips.title` | Trips | M12 |  | S3-Lists F0, S8-Trips F0 | board | The large title (same word as the tab). |
| `trips.filter.all` | All | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.filter.driving` | Driving | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.filter.riding` | Riding | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.section.upcoming` | Upcoming | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.section.past` | Past | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.row.pickup` | Pickup {{from}} – {{to}} | M12 | {{from}} {{to}} | S3-Lists F0, S8-Trips F0 | board | Read aloud with trip.pickupRange.a11y ("Pickup between {{from}} and {{to}}", 07 §9.2): the same words, so no second key (fix round 1). To-campus only: the pickup range is a to-campus line (07 §8.2); from a campus the line is trip.leavesCampus (05:886: "every from-campus viewer") (fix round 2). |
| `trips.row.leaves` | Leaves {{time}} | M12 | {{time}} | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.row.left` | Left {{time}} | M12 | {{time}} | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.row.pickedUp` | Picked up {{time}} | M12 | {{time}} | S3-Lists F0 | board |  |
| `trips.row.passengers_one` | {{count}} passenger | M11, M12 | {{count}} | S3-Lists F0 | derived | derived. |
| `trips.row.passengers_other` | {{count}} passengers | M11, M12 | {{count}} | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.row.occupancy` | $t(trips.row.passengers, {"count": {{passengers}}}), $t(trip.occupancy.seatsLeft, {"count": {{seats}}}) | M12 | {{passengers}} {{seats}} | S3-Lists F0, S8-Trips F0 ("2 passengers, 1 seat left") | board | Two counts: i18next nesting. Home writes the same pair with " · " (home.nextRide.occupancy). |
| `trips.row.repeat` | Every {{day}} | M12 | {{day}} | S8-Trips F0 (S0-106) | board | Same words as trip.repeat; kept apart in case the row needs a shorter form. |
| `trips.status.confirmed` | Confirmed | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.status.open` | Open | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.status.cancelledByDriver` | Cancelled by driver | M12 |  | S3-Lists F0 | board |  |
| `trips.status.completed` | Completed | M12 |  | S3-Lists F0, S8-Trips F0 | board |  |
| `trips.empty` | No trips in the next 7 days. | M12 |  | S8-Trips F2, S2-Welcome (empty states) | board |  |
| `trips.empty.offerRide` | Offer a ride | M12 |  | S8-Trips F2 | board |  |
| `trips.error.loadFailed` | Something went wrong. Your trips didn't load. | M12 |  | S3-States F2 | board |  |

### M13: Requests

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `requests.title` | Requests | M13 |  | S8-Requests F0 | board |  |
| `requests.section.toAnswer` | To answer | M13 |  | S8-Requests F0 | board |  |
| `requests.section.sent` | Sent | M13 |  | S8-Requests F0 | board |  |
| `requests.section.history` | History | M13 |  | S8-Requests F0 | board |  |
| `requests.row.asksForSeat.to` | Asks for a seat · {{date}}, to {{campusCode}} | M13 | {{date}} {{campusCode}} | S8-Requests F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `requests.row.asksForSeat.from` | Asks for a seat · {{date}}, from {{campusCode}} | M13 | {{date}} {{campusCode}} | derived from requests.row.asksForSeat.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `requests.row.effect` | Adds {{minutes}} min · at {{campusCode}} {{time}} | M13 | {{minutes}} {{campusCode}} {{time}} | S8-Requests F0 | board | To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `requests.row.effectEstimate` | Adds {{minutes}} min · at {{campusCode}} about {{time}} | M13, M29 | {{minutes}} {{campusCode}} {{time}} | S8-Requests F0, S8-Accept F2 | board | The board writes "about" only on the row at risk; see notes. To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `requests.row.invitesYou.to` | Invites you · {{date}}, to {{campusCode}} | M13 | {{date}} {{campusCode}} | S8-Requests F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `requests.row.invitesYou.from` | Invites you · {{date}}, from {{campusCode}} | M13 | {{date}} {{campusCode}} | derived from requests.row.invitesYou.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `invite.pickupLine` | Pickup {{from}} – {{to}} · arrives by {{time}} | M13, M29 | {{from}} {{to}} {{time}} | S8-Requests F0, S8-Accept F1 | board | Shared by two screens, so it keeps 07 §8.2's vocabulary prefix invite.*. To-campus only: the pickup range is a to-campus line (07 §8.2); from a campus the line is trip.leavesCampus (05:886: "every from-campus viewer") (fix round 2). |
| `invite.pickupLine.a11y` | Pickup between {{from}} and {{to}}, arrives by {{time}} | M13, M29 | {{from}} {{to}} {{time}} | 07 §9.2 (a range is read "between … and …" in invites) | derived | derived: the spoken form of invite.pickupLine, written from 07 §9.2's pattern (a range is read "between … and …" in invites); fix round 1 marked it "doc" by mistake (fix round 2). To-campus only: the pickup range is a to-campus line (07 §8.2); from a campus the line is trip.leavesCampus (05:886: "every from-campus viewer") (fix round 2). |
| `promise.lateBy` | {{minutes}} min after your {{time}} | M13, M28 | {{minutes}} {{time}} | S8-Requests F0, S7-Find F1 | board | The amber footer of a request or row that would make the driver late. |
| `requests.sent.rideRequest.title` | Your ride request · {{date}} | M13 | {{date}} | S8-Requests F0 | board | Was passengerRequest.sent.title: these rows are M13's (namespace requests, 05 §5); 07 §8.2's passengerRequest.* names the concept (conflict 26). |
| `requests.sent.rideRequest.route.to` | {{area}} to {{campus}}, arrive by {{time}} | M13 | {{area}} {{campus}} {{time}} | S8-Requests F0 | board | Only the to-campus form is drawn. Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `requests.sent.rideRequest.route.from` | {{campus}} to {{area}}, leave at {{time}} | M13 | {{campus}} {{area}} {{time}} | derived from requests.sent.rideRequest.route.to | derived | derived: a from-campus ride request carries a departure time, not an arrival time (03:408, time_kind depart_at). Fix round 2. |
| `requests.sent.rideRequest.waiting` | Waiting for invites | M13 |  | S8-Requests F0 | board |  |
| `requests.sent.rideRequest.remove` | Remove my request | M13 |  | S8-Requests F0 | board |  |
| `requests.sent.request.title.to` | Your request · {{date}}, to {{campusCode}} | M13 | {{date}} {{campusCode}} | S8-Requests F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `requests.sent.request.title.from` | Your request · {{date}}, from {{campusCode}} | M13 | {{date}} {{campusCode}} | derived from requests.sent.request.title.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `requests.status.pending` | Pending | M13 |  | S8-Requests F0 | board |  |
| `requests.sent.withdraw` | Withdraw | M13 |  | S8-Requests F0 | board |  |
| `requests.history.accepted` | Accepted your request · {{date}} | M13 | {{date}} | S8-Requests F0 | board | Only the accepted History row is drawn. |
| `requests.status.expired` | Expired | M13 History |  | S2-Cards ("Expired": the stopped timer) | board | From the S2-Cards state specimen; no current screen frame shows it. Was request.status.expired (M13's namespace is requests). |
| `requests.status.withdrawnAuto` | Withdrawn automatically: another request was accepted | M13 History |  | 05 M13 History (line 750); 05 §19.2 req-02 (line 1930) | doc | The other pending request once one is accepted. 05:750 words the History row in full, so the value is that text (fix round 1 had cut the reason). req-02 (05:1930) says the row "shows 'Withdrawn automatically'", which this text starts with; its Maestro assertion must match the whole text (design fix proposed in fixes-r2.md). Not drawn. Fix rounds 1 and 2. |
| `requests.empty` | No requests. Requests you send and invites you receive appear here. | M13 |  | S2-Welcome (empty states, S0-59) | board | Not redrawn on S8-Requests. |

### M16 to M21: publish

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `publish.title` | Offer a ride | M16, M19, M20 |  | S7-Route F0, S7-Seats F0, S7-Published F2 | board |  |
| `publish.step` | {{step}} of {{total}} | M16, M19, M20 | {{step}} {{total}} | S7-Route F0 ("1 of 3"), S7-Seats F0-F1 | board |  |
| `route.from.pickup` | From · pickup point | M22, M24 |  | S3-Forms F0, S6-WhereTo F2, S6-Post F0 | fixed | fixed 05 §13.3. |
| `route.to.campus` | To · campus | M22, M24, M16 |  | S3-Forms F0, S7-Route F0 | fixed | fixed 05 §13.3. |
| `route.from.campus` | From · campus | M22, M16 |  | S3-Forms F2, S7-Route F1 | fixed | fixed 05 §13.3. |
| `route.to.dropoff` | To · drop-off point | M22 |  | S3-Forms F2 | fixed | fixed 05 §13.3. |
| `route.from.start` | From · your start | M16 |  | S7-Route F0, S7-Time F0 | board |  |
| `route.to.destination` | To · where you're heading | M16 |  | S7-Route F1, S7-Time F1 | board |  |
| `route.to.destination.placeholder` | Where are you heading? | M16 |  | S7-Route F1 | board |  |
| `route.from.pickup.a11y` | From {{place}}. Change the pickup point | M22 | {{place}} | S3-Forms F0, S6-WhereTo F2 | board |  |
| `route.to.campus.a11y` | To {{campus}}. Change the campus | M22, M16 | {{campus}} | S3-Forms F0, S7-Route F0 | board |  |
| `route.from.campus.a11y` | From {{campus}}. Change the campus | M22, M16 | {{campus}} | S3-Forms F2, S7-Route F1 | board |  |
| `route.to.dropoff.a11y` | To {{place}}. Change the drop-off point | M22 | {{place}} | S3-Forms F2 | board |  |
| `route.from.start.a11y` | From {{place}}. Change the point | M16 | {{place}} | S7-Route F0 | board |  |
| `route.to.destination.a11y` | To {{place}}. Change the point | M16 | {{place}} | S7-Time F1 | board |  |
| `route.to.destination.empty.a11y` | Where are you heading? Choose the point | M16 |  | S7-Route F1 | board |  |
| `route.swap.fromCampus.a11y` | Swap the direction: from {{campus}} | M22, M16 | {{campus}} | S3-Forms F0, S7-Route F0 | fixed | fixed 05 §13.3. |
| `route.swap.toCampus.a11y` | Swap the direction: to {{campus}} | M22, M16 | {{campus}} | S3-Forms F2, S7-Route F1 | fixed | fixed 05 §13.3. |
| `publish.time.leaveAt.label` | Leave at | M16, M30 |  | S7-Route F0, S7-Time F0, S8-Changes F0 | board | To-campus only; from a campus the field is trip.time.leaveCampusAt.label (05:810) (fix round 2). |
| `publish.time.latestArrival.label` | At {{campus}} by | M16, M30 | {{campus}} | S7-Route F0, S7-Time F0, S8-Changes F0 | board | Key name from 05 §13.2's example. To-campus only; from a campus the field is trip.time.leaveCampusAt.label (05:810) (fix round 2). |
| `trip.time.leaveCampusAt.label` | Leave {{campus}} at | M22, M16 | {{campus}} | S3-Forms F2, S7-Route F1, S7-Time F1 | board |  |
| `publish.time.usualDrive` | Usually {{minutes}} min at this hour | M16 | {{minutes}} | S7-Route F0, S7-Time F0 | board |  |
| `publish.time.repeat.on` | Every {{day}} · holidays are skipped | M16 | {{day}} | S7-Time F0 (S0-101) | board | S7-Route F0 (S0-100, same day, earlier) drew "Repeats every Monday until you stop it"; S0-101 is later. |
| `errors.promise_impossible` | With {{minutes}} min of driving: {{earliest}} or later | M16, M30 | {{minutes}} {{earliest}} | S7-Time F2 | board | 05 §4.4 (S0-101) has the same text with a final full stop. |
| `errors.horizon_exceeded.min_lead` | Leave at least {{minutes}} min from now: {{earliest}} or later | M16, M30 | {{minutes}} {{earliest}} | S7-Time F3 | board | 05 §4.4 (S0-101) has the same text with a final full stop. |
| `publish.seats.label` | Seats | M19, M30 |  | S7-Seats F0, S8-Changes F0 | board |  |
| `publish.seats.stepper.a11y` | Seats, {{count}} | M19, M30 | {{count}} | S7-Seats F0, S8-Changes F0 | board | S3-Forms drew "Seats, 3 of 4"; the later boards drop the maximum. |
| `publish.seats.decrease.a11y` | One seat less | M19, M30 |  | S7-Seats F0, S8-Changes F0 | board | S3-Forms drew "One seat fewer"; see notes. |
| `publish.seats.increase.a11y` | One seat more | M19, M30 |  | S7-Seats F0, S3-Forms | board |  |
| `publish.review.map.to.a11y` | Your route from {{area}} to {{campus}} | M20 | {{area}} {{campus}} | S7-Seats F1, S7-Published F2 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `publish.review.map.from.a11y` | Your route from {{campus}} to {{area}} | M20 | {{campus}} {{area}} | derived from publish.review.map.to.a11y | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `publish.review.repeat` | {{date}}, then every {{day}} | M20 | {{date}} {{day}} | S7-Seats F1, S7-Published F2 | board |  |
| `publish.review.times.to` | Leave {{time}} · at {{campusCode}} by {{promise}} | M20 | {{time}} {{campusCode}} {{promise}} | S7-Seats F1, S7-Published F2 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `publish.review.times.from` | Leave {{campusCode}} at {{time}} | M20 | {{campusCode}} {{time}} | derived from publish.review.times.to | derived | derived: from a campus the driver's promise is the departure from the campus (APP-CONCEPT.md:56), worded as M16's field "Leave {{campus}} at" (05:810). Fix round 2. |
| `publish.review.seats_one` | {{count}} seat | M20 | {{count}} | S7-Seats F1 | derived | derived; the Core part of "3 seats · $1.65 per seat" (the amount is X3). |
| `publish.review.seats_other` | {{count}} seats | M20 | {{count}} | S7-Seats F1 | board | The Core part of the drawn line; see the X3 key publish.review.seatsWithShare. |
| `publish.review.publish` | Publish | M20 |  | S7-Seats F1, S7-Published F2 | board | 07 §8.1 gives "Publish trip" as its example; the board (S0-102) says "Publish". |
| `publish.done.title` | Your trip is published | M21 |  | S7-Published F0 | board |  |
| `publish.done.summary.repeat.to` | {{date}}, then every {{day}} · To {{campus}} | M21 | {{date}} {{day}} {{campus}} | S7-Published F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `publish.done.summary.repeat.from` | {{date}}, then every {{day}} · From {{campus}} | M21 | {{date}} {{day}} {{campus}} | derived from publish.done.summary.repeat.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `publish.done.findPassengers` | Find passengers now | M21 |  | S7-Published F0 | board |  |
| `publish.done.addReturn` | Add the return trip | M21 |  | S7-Published F0 | board |  |
| `publish.visibility_notice` | Your route, your departure pin and the stops are visible to signed-in USJ members searching for this campus, direction and time. Stop names are shown only to people in your car. | M16 to M20 (publish) |  | 08 §20.8 (line 1478) | doc | Key and text from 08 §20.8 ("publish screen"). Not drawn on the S7 boards. Since S0-95 searchers see the other riders' stops as approximate areas, so "the stops are visible" needs 08's rewording (conflict 24). Fix round 1. |
| `live.consent.title` | Live location while you drive | M38 |  | S7-Published F2 (also the sheet's accessible name) | board |  |
| `live.disclosure` | To offer rides, you share your live location while you drive. Only the booked passengers of the trip see your position on the map, from when you tap Start trip until the trip ends: arrival at the campus, the last drop-off, or the time limit (30 minutes after the planned arrival, and never more than 2 hours). During the trip only, the app keeps using your location when it is in the background or the screen is off. Your location is sent live and never stored. During the trip your phone also uses your location, on the device only, to detect arrival at the campus; only the 'arrived' event is sent, never the position. If you don't accept, you can still ride as a passenger, but you can't offer rides. If your phone's location is off during a trip, the trip still goes ahead and your passengers see that your location isn't shared. You can withdraw this in the Privacy centre; it then applies from your next trip. | M38 |  | S7-Published F2 | board | Key and text from 08 §20.8 (live_location@v2, versioned; a sensitive text for the D11 review). The board matches 08 word for word. |
| `live.consent.body.a11y` | About live location | M38 |  | S7-Published F2 (the scrolling region's name) | board |  |
| `live.consent.accept` | Share my location | M38 |  | S7-Published F2 | board | With "Not now" (common.notNow) beside it, as 08 §20.8 (S0-103) says. |
| `onboarding.notifications.driver.title` | Get told when someone asks for a seat | M07 (a sheet on M21, at the first publish) |  | S7-Published F1 | board | Namespace onboarding.notifications, as 05 M07's Route line writes it (05:672); 05:671 says the lines below it still apply after S0-78 moved the question into a sheet (fix round 2; was notifications.prompt.*). |
| `onboarding.notifications.driver.body` | A notification when a passenger asks for a seat or answers your invite. You can change this in Settings. | M07 (a sheet on M21) |  | S7-Published F1 | board | Namespace onboarding.notifications, as 05 M07's Route line writes it (05:672); 05:671 says the lines below it still apply after S0-78 moved the question into a sheet (fix round 2; was notifications.prompt.*). |
| `onboarding.notifications.passenger.title` | Get told when {{name}} answers | M07 (a sheet on M27, at the first request) | {{name}} | S6-Detail F5 | board | Namespace onboarding.notifications, as 05 M07's Route line writes it (05:672); 05:671 says the lines below it still apply after S0-78 moved the question into a sheet (fix round 2; was notifications.prompt.*). |
| `onboarding.notifications.passenger.body` | A notification when your request is accepted or declined. You can change this in Settings. | M07 (a sheet on M27) |  | S6-Detail F5 | board | Namespace onboarding.notifications, as 05 M07's Route line writes it (05:672); 05:671 says the lines below it still apply after S0-78 moved the question into a sheet (fix round 2; was notifications.prompt.*). |
| `onboarding.notifications.turnOn` | Turn on notifications | M07 (the sheet on M21 and M27) |  | S6-Detail F5, S7-Published F1 | board | Namespace onboarding.notifications, as 05 M07's Route line writes it (05:672); 05:671 says the lines below it still apply after S0-78 moved the question into a sheet (fix round 2; was notifications.prompt.*). |

### M17: pin picker

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `pin.about.title` | About this point | M17 |  | S6-Pin F0, F2; S7-Route F2 | board |  |
| `pin.search_pickup_hint` | Choose a nearby corner or landmark rather than your front door. Your driver and passengers see this exact point; people searching for this trip see only an approximate area around it. | M17 (pickup) |  | S6-Pin F0 | board | Key and text from 08 §20.8 (S0-92, last words S0-95), without the opening "Tip: ", which 07 §8.3's \btips?\b pattern refuses (fix round 1, the recommended option (a)). 08 §20.8 and the S6-Pin board follow. |
| `pin.departure_hint` | Choose a nearby corner or landmark rather than your front door. People searching for your trip see this exact point. | M17 (driver start) |  | S7-Route F2 | board | Key and text from 08 §20.8 (S0-100), without the opening "Tip: " (07 §8.3; fix round 1, option (a)). 08 §20.8 and the S7-Route board follow. |
| `pin.location_explainer` | CoUSJ can use your location once to place the pin near you. We store only the pin you confirm, never your location history. You can also drop the pin by hand. | M17 (first tap on Use my location) |  | 08 §20.8 (line 1474) | doc | Text from 08 §20.8 (location_pin@v1), shown before the phone's own prompt, with Continue (common.continue). 08 names the key location.pin_explainer; renamed into M17's namespace pin (05 §5); 05 §10.1 quotes a different sentence for the same sheet (conflict 23). Not drawn. Fix round 1. |
| `pin.location.approximate` | Approximate location: move the pin to the exact corner. | M17 |  | 05 §10.1 | doc | When the phone gives only an approximate position. Not drawn. Fix round 1. |
| `pin.location.off` | Location is off for CoUSJ. You can still tap the map or pick a common spot. | M17 (S-PERM) |  | 05 §10.1 | doc | With Open settings (common.openSettings) and Close (common.close). Not drawn. Fix round 1. |
| `pin.location.servicesOff` | Turn on location services | M17 |  | 05 §10.1 | doc | When the phone's location services are off (iOS: with Open settings). Not drawn. Fix round 1. |
| `pin.peek.place` | Near {{place}} | M17 | {{place}} | S6-Pin F0, S7-Route F2 | board |  |
| `pin.peek.driveTime.to` | {{minutes}} min to {{campus}} | M17 | {{minutes}} {{campus}} | S6-Pin F0, S7-Route F2 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `pin.peek.driveTime.from` | {{minutes}} min from {{campus}} | M17 | {{minutes}} {{campus}} | derived from pin.peek.driveTime.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `pin.useMyLocation` | Use my location | M17 |  | S6-Pin F2 | board |  |
| `pin.commonSpots` | Common spots | M17 |  | S6-Pin F2 | board |  |
| `pin.recent` | Recent | M17 |  | S6-Pin F2 | board |  |
| `pin.recent.usedOn` | Used on {{date}} | M17 | {{date}} | S6-Pin F2 | board |  |
| `pin.confirm` | Confirm this point | M17 |  | S6-Pin F0, S7-Route F2 | board |  |

### M22, M23, M24: finding a ride

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `find.campus.title` | Where to? | M22 |  | S6-WhereTo F0, S3-Forms F0 | board | Same words as home.whereTo.title. |
| `find.campus.search.placeholder` | Search a campus | M22 |  | S6-WhereTo F0, S3-Forms | board |  |
| `find.campus.recent` | Recent | M22 |  | S6-WhereTo F0 | board |  |
| `find.campus.all` | All campuses | M22 |  | S6-WhereTo F0 | board |  |
| `find.trip.arriveBy.label` | Arrive at {{campus}} by | M22 | {{campus}} | S3-Forms F0, S6-WhereTo F2 | board | To-campus only; from a campus the field is trip.time.leaveCampusAt.label (05:810) (fix round 2). |
| `find.trip.search` | Search | M22 |  | S3-Forms F0, S6-WhereTo F2 | board |  |
| `find.results.title.to_one` | {{count}} driver going to {{campus}} | M23 | {{count}} {{campus}} | S6-Results F0 | derived | derived. Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `find.results.title.from_one` | {{count}} driver leaving {{campus}} | M23 | {{count}} {{campus}} | derived from find.results.title.to_one | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `find.results.title.to_other` | {{count}} drivers going to {{campus}} | M23 | {{count}} {{campus}} | S6-Results F0, S2-Cards | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `find.results.title.from_other` | {{count}} drivers leaving {{campus}} | M23 | {{count}} {{campus}} | derived from find.results.title.to_other | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `find.results.postRequest` | Post my request | M23 |  | S6-Results F0 | board |  |
| `find.results.empty.to` | No driver matches yet for {{from}} – {{to}} to {{campus}}. | M23 | {{from}} {{to}} {{campus}} | S6-Results F3 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `find.results.empty.from` | No driver matches yet for {{from}} – {{to}} from {{campus}}. | M23 | {{from}} {{to}} {{campus}} | derived from find.results.empty.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `find.results.empty.to.a11y` | No driver matches yet between {{from}} and {{to}} to {{campus}}. | M23 | {{from}} {{to}} {{campus}} | 07 §9.2 | derived | derived: the spoken form of find.results.empty.to, written from 07 §9.2's pattern (a range is read "between … and …"); fix round 1 marked it "doc" by mistake. Renamed with ".to" in fix round 2. |
| `find.results.empty.from.a11y` | No driver matches yet between {{from}} and {{to}} from {{campus}}. | M23 | {{from}} {{to}} {{campus}} | derived from find.results.empty.to.a11y | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `find.post.title` | Post my request | M24 |  | S6-Post F0 (also the sheet's accessible name) | board | Namespace find.post (05 M24); was passengerRequest.post.* after 07 §8.2 (conflict 26). |
| `find.post.when.to` | {{date}} · arrive by {{time}} | M24 | {{date}} {{time}} | S6-Post F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `find.post.when.from` | {{date}} · leave at {{time}} | M24 | {{date}} {{time}} | derived from find.post.when.to | derived | derived: a from-campus ride request carries a departure time (03:408, time_kind depart_at). Fix round 2. |
| `find.post.note.label` | Note to drivers (optional) | M24 |  | S6-Post F0 | board |  |
| `find.post.submit` | Post my request | M24 |  | S6-Post F0 | board |  |

### M26, M27: trip detail and requesting a seat

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trip.stops.departure` | Departure | M26 |  | S3-MapSheet F0 | board |  |
| `trip.stops.pickup` | Pickup | M26 (another rider's stop, before booking) |  | S3-MapSheet F0 | board |  |
| `trip.stops.you` | You | M26 (your stop and its chip) |  | S3-MapSheet F0 | board |  |
| `trip.stops.yourPickup` | Pickup · {{place}} | M26 | {{place}} | S3-MapSheet F0 | board |  |
| `trip.stops.campus` | The campus | M26 |  | S3-MapSheet F0 | board |  |
| `trip.stops.approximate` | Near {{area}} (approximate) | M26 (another rider's stop, before booking) | {{area}} | S0-95 (00-DESIGN-INDEX line 1400) | doc | S0-95: "the StopList reads 'Near Dekwaneh (approximate)'". Not drawn as a StopList row. Fix round 1. |
| `trip.stop.a11y` | Stop {{index}}, about {{time}}, {{shortName}}, {{place}}. | M26, M36 (StopList, after booking) | {{index}} {{time}} {{shortName}} {{place}} | S1-People read-aloud note ("Stop 1, about 07:34, Maya K., near Dbayeh.") | board | The StopList reads the short name as written (07 §9.2, S0-34), so {{shortName}}, not the full name (fix round 1). 05 §13.2's example is "Stop {{index}}: {{label}}, about {{time}}"; 07 §5.4 has a third order: conflict 10. |
| `trip.stop.prospect.a11y` | Stop {{index}}, about {{time}}, near {{area}}, approximate. | M26 (StopList, before booking) | {{index}} {{time}} {{area}} | 05 P3; 07 §5.4 Before acceptance; S0-95 | derived | derived: written from 05 P3 (no names before booking), 07 §5.4 "Before acceptance" and S0-95's approximate areas; no doc words this sentence (fix round 1 marked it "doc"; corrected in fix round 2). |
| `promise.line` | Promise: at {{campus}} by {{time}} | M26 | {{campus}} {{time}} | S3-MapSheet F0 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.occupancy` | $t(trip.occupancy.riders, {"count": {{riders}}}) · $t(trip.occupancy.seatsLeft, {"count": {{seats}}}) | M26 | {{riders}} {{seats}} | S3-MapSheet F0 ("1 rider booked · 2 seats left") | board | Two counts: i18next nesting. |
| `trip.occupancy.riders_one` | {{count}} rider booked | M26 | {{count}} | S3-MapSheet F0 | board |  |
| `trip.occupancy.riders_other` | {{count}} riders booked | M26 | {{count}} | S3-MapSheet F0 | derived | derived. |
| `trip.occupancy.seatsLeft_one` | {{count}} seat left | M11, M12, M26 | {{count}} | S5-NextRide F1, S3-Lists F0 | board |  |
| `trip.occupancy.seatsLeft_other` | {{count}} seats left | M11, M12, M26 | {{count}} | S3-MapSheet F0 | board |  |
| `trip.actions.requestSeat` | Request a seat | M26 |  | S6-Detail F0, S3-MapSheet F0 | board |  |
| `trip.state.requestPending` | Request pending | M26 |  | S6-Detail F4 | board | 05 M26 writes "Request pending · expires 07:10"; the board shows the first part only. |
| `trip.actions.withdrawRequest` | Withdraw request | M26 |  | S6-Detail F4 | board |  |
| `trip.actions.messageDriver` | Message {{driver}} | M26, M36 | {{driver}} | S8-TripPage F1, S9-Day F3 | board | S0-110 and S0-113 write "Message {{driver}}" and the board draws "Message Karim"; the full name wins (APP-CONCEPT §2, 07 §8.2; conflict 1, fix round 1). S3-Messages (S0-67) drew "Message the driver"; S0-110 is later. |
| `trip.actions.cancelSeat` | Cancel my seat | M26 |  | S8-TripPage F1, S8-Changes F2 | board |  |
| `trip.actions.edit` | Edit trip | M26 (driver) |  | S8-TripPage F0 | board |  |
| `trip.actions.cancelTrip` | Cancel trip | M26 (driver) |  | S8-TripPage F0 | board |  |
| `trip.actions.findPassengers` | Find passengers | M26 (driver) |  | S8-TripPage F0 | board |  |
| `trip.driverLine` | Leaves {{time}} · at {{campusCode}} by {{promise}} | M26 (driver) | {{time}} {{campusCode}} {{promise}} | S8-TripPage F0, S8-Changes F1 | board | To-campus only: from a campus the driver's line is trip.leavesCampus too (05:886: "the driver and every from-campus viewer"; fix round 2). |
| `trip.repeat` | Every {{day}} | M26 | {{day}} | S8-TripPage F0 | board |  |
| `trip.passengerList.title_one` | Passengers · {{count}} seat left | M26 (driver) | {{count}} | S8-TripPage F0 | board | Was trip.passengers.*, which is M28's namespace (05 §5). |
| `trip.passengerList.title_other` | Passengers · {{count}} seats left | M26 (driver) | {{count}} | S8-TripPage F0 | derived | derived. |
| `trip.passengerList.row.stop` | {{place}} · {{time}} | M26, M36 | {{place}} {{time}} | S8-TripPage F0, S9-Day F1 | board |  |
| `trip.weeklySeat` | Your weekly seat · every {{day}} | M26 (passenger) | {{day}} | S8-TripPage F1 | board |  |
| `trip.alsoInCar` | Also in the car | M26 (passenger) |  | S8-TripPage F1 | board |  |
| `trip.state.departureMoved` | Departure moved: {{old}} → {{new}} | M26 | {{old}} {{new}} | S3-Messages F4 | fixed | fixed 05 §13.3. |
| `trip.state.changedAction` | Keep your seat or cancel for free | M26 |  | S3-Messages F4 | fixed | fixed 05 §13.3. |
| `trip.request.title` | Request a seat | M27 |  | S6-Detail F2 (also the sheet's accessible name) | board |  |
| `trip.request.subtitle.to` | {{name}} · {{date}} · To {{campus}} | M27 | {{name}} {{date}} {{campus}} | S6-Detail F2 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `trip.request.subtitle.from` | {{name}} · {{date}} · From {{campus}} | M27 | {{name}} {{date}} {{campus}} | derived from trip.request.subtitle.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `trip.request.pickup.label` | Your pickup | M27 |  | S6-Detail F2 | board |  |
| `trip.request.dropoff.label` | Your drop-off | M27 |  | derived from trip.request.pickup.label | derived | derived: from a campus the requester's point is a drop-off (03:998; 05 §13.3 route.to.dropoff "To · drop-off point"). The drop-off's detail line is not drawn (notes §4). Fix round 2. |
| `trip.request.pickup.detail` | {{from}} – {{to}} · adds {{minutes}} min for the driver | M27 | {{from}} {{to}} {{minutes}} | S6-Detail F2 | board | To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `trip.request.pickup.detail.a11y` | Pickup between {{from}} and {{to}}, adds {{minutes}} min for the driver | M27 | {{from}} {{to}} {{minutes}} | 07 §9.2 (a range is read "between … and …" in sheets) | derived | derived: the spoken form of trip.request.pickup.detail, written from 07 §9.2's pattern (a range is read "between … and …" in sheets); fix round 1 marked it "doc" by mistake (fix round 2). To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `trip.request.note.label` | Note to the driver (optional) | M27 |  | S6-Detail F2 | board | S3-Forms drew "Note for the driver"; S6-Detail (S0-95) is later. |
| `trip.request.expiry` | Expires at {{time}} if {{driver}} doesn't answer. | M27 | {{time}} {{driver}} | S6-Detail F2 | board | The board draws "Karim"; the full name wins (conflict 1, fix round 1). |
| `trip.request.submit` | Request a seat | M27 |  | S6-Detail F2 | board |  |

### M28: find passengers

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trip.passengers.title_one` | {{count}} passenger matches | M28 | {{count}} | S7-Find F0 | derived | derived. |
| `trip.passengers.title_other` | {{count}} passengers match | M28 | {{count}} | S7-Find F0 | board |  |
| `trip.passengers.subtitle.to` | {{date}} · To {{campus}} · leave {{time}} | M28 | {{date}} {{campus}} {{time}} | S7-Find F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `trip.passengers.subtitle.from` | {{date}} · From {{campus}} · leave {{time}} | M28 | {{date}} {{campus}} {{time}} | derived from trip.passengers.subtitle.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `trip.passengers.row.area` | Near {{area}} · by {{time}} | M28 | {{area}} {{time}} | S7-Find F0 | board | To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `trip.passengers.row.adds` | adds {{minutes}} min | M28 | {{minutes}} | S7-Find F0 | board |  |
| `trip.passengers.row.invited` | Invited | M28 |  | S7-Find F2 | board |  |
| `trip.passengers.invite` | Invite {{name}} | M28 | {{name}} | S7-Find F0 | board |  |
| `trip.passengers.inviteSent` | Invite sent to {{name}} | M28 | {{name}} | S7-Find F2 | board | Snackbar. |
| `trip.passengers.lateSheet.title` | Invite anyway? | M28 |  | S7-Find F3 | board |  |
| `trip.passengers.lateSheet.body` | With {{name}}'s stop you'd reach {{campus}} at about {{time}}, {{minutes}} min after your promise ({{promise}}). | M28 | {{name}} {{campus}} {{time}} {{minutes}} {{promise}} | S7-Find F3 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.passengers.lateSheet.confirm` | Invite anyway | M28 |  | S7-Find F3 | board |  |
| `trip.passengers.empty` | Nobody is looking along your route right now. We'll notify you when someone posts a request that fits. | M28 |  | S7-Find F4 | board |  |
| `trip.passengers.empty.back` | Back to my trip | M28 |  | S7-Find F4 | board |  |

### M29: request or invite detail

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `request.detail.asksForSeat` | asks for a seat | M29 |  | S8-Accept F0 | board | The line under the name (name and verb on two lines). |
| `request.detail.title` | {{name}} asks for a seat | M29 | {{name}} | S8-Accept F2 | board | The same on one line (the late-risk frame). |
| `request.detail.invitesYou` | invites you | M29 |  | S8-Accept F1 | board |  |
| `request.detail.effect` | Adds {{minutes}} min · at {{campusCode}} {{time}}, your promise {{promise}} | M29 | {{minutes}} {{campusCode}} {{time}} {{promise}} | S8-Accept F0 | board | To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `request.detail.lateRisk` | {{minutes}} min after your promise ({{time}}) | M29 | {{minutes}} {{time}} | S8-Accept F2 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `request.detail.note` | "{{note}}" | M29 | {{note}} | S8-Accept F0 | board | The passenger's note in quotation marks (a key so other languages can use their own marks). |
| `request.actions.accept` | Accept | M29 |  | S8-Accept F0, S1-People | board |  |
| `request.actions.decline` | Decline | M29 |  | S8-Accept F0, S1-People | board |  |
| `request.acceptLate.title` | Accept anyway? | M29 |  | S8-Accept F3 | board |  |
| `request.acceptLate.body` | With {{name}}'s stop you'd reach {{campus}} at about {{time}}, {{minutes}} min after your promise ({{promise}}). The late-arrival rules still apply. | M29 | {{name}} {{campus}} {{time}} {{minutes}} {{promise}} | S8-Accept F3 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `request.acceptLate.confirm` | Accept anyway | M29 |  | S8-Accept F3 | board |  |

### M30, M31, M32: changes and cancellations

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trip.edit.title` | Edit trip | M30 |  | S8-Changes F0 | board |  |
| `trip.edit.scope.once` | Only {{date}} | M30 | {{date}} | S8-Changes F0 | board |  |
| `trip.edit.scope.series` | Every {{day}} | M30 | {{day}} | S8-Changes F0 | board |  |
| `trip.edit.start` | Start | M30 |  | S8-Changes F0 | board |  |
| `trip.edit.notice_one` | {{count}} passenger will be told and can cancel for free. | M30 | {{count}} | S8-Changes F0 | derived | derived. |
| `trip.edit.notice_other` | {{count}} passengers will be told and can cancel for free. | M30 | {{count}} | S8-Changes F0 | board |  |
| `trip.edit.save` | Save changes | M30 |  | S8-Changes F0 | board |  |
| `cancel.trip.title` | Cancel your trip? | M31 (driver) |  | S8-Changes F1 (also the sheet's accessible name) | board | Namespace cancel, beside 05 §13.3's fixed cancel.seat.* (S0-67), not M31's older trip.cancel: conflict 27. |
| `cancel.trip.scope.once` | Only {{date}} | M31 | {{date}} | S8-Changes F1 | board |  |
| `cancel.trip.scope.series` | Every {{day}} from now on | M31 | {{day}} | S8-Changes F1 | board |  |
| `cancel.trip.notice_one` | {{count}} passenger will be told. | M31 | {{count}} | S8-Changes F1 | derived | derived. The Core sheet has no refund sentence: refunds exist only with X6 (conflict 21; extras key cancel.trip.noticeRefund). Fix round 1. |
| `cancel.trip.notice_other` | {{count}} passengers will be told. | M31 | {{count}} | S8-Changes F1 | derived | derived: the board draws "2 passengers will be told and fully refunded." (S8-Changes F1); the Core text drops the refund, which exists only with X6 (S0-58, index:15 and 1363; S0-115's Core no-show line drops it the same way; conflict 21). Fix round 1 marked it "board" by mistake (fix round 2). |
| `cancel.trip.confirm` | Cancel trip | M31 |  | S8-Changes F1 | board |  |
| `cancel.trip.keep` | Keep my trip | M31 |  | S8-Changes F1 | board |  |
| `cancel.seat.title` | Cancel your seat? | M31 (passenger) |  | S3-Messages F0-F3 | fixed | fixed 05 §13.3. |
| `cancel.seat.trip.to` | {{date}}, {{time}} · To {{campus}} | M31 (passenger) | {{date}} {{time}} {{campus}} | S3-Messages F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `cancel.seat.trip.from` | {{date}}, {{time}} · From {{campus}} | M31 (passenger) | {{date}} {{time}} {{campus}} | derived from cancel.seat.trip.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `cancel.seat.late` | Departure is less than 2 hours away, so this counts as a late cancellation. {{driver}} will be notified. | M31 | {{driver}} | S3-Messages F2 | fixed | fixed 05 §13.3 ({{driver}} = the full name). |
| `cancel.seat.confirm` | Cancel my seat | M31 |  | S3-Messages F0 | fixed | fixed 05 §13.3. |
| `cancel.seat.keep` | Keep my seat | M31 |  | S3-Messages F0 | fixed | fixed 05 §13.3. |
| `cancel.seat.done` | Seat cancelled. {{driver}} was notified. | M26 snackbar | {{driver}} | S3-Messages F6 | fixed | fixed 05 §13.3. |
| `trip.changes.title` | {{driver}} changed {{day}}'s trip | M32 | {{driver}} {{day}} | S8-Changes F2 (also the sheet's accessible name) | board | The board draws "Karim"; the full name wins (conflict 1, fix round 1). Same words as home.attention.tripChanged. |
| `trip.changes.row.departure` | Departure | M32 |  | S8-Changes F2 | board |  |
| `trip.changes.row.pickup` | Pickup | M32 |  | S8-Changes F2 | board |  |
| `trip.changes.row.arrival` | At {{campusCode}} by | M32 | {{campusCode}} | S8-Changes F2 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `trip.changes.keep` | Keep my seat | M32 |  | S8-Changes F2 | board |  |
| `trip.changes.cancelFree` | Cancel for free | M32 |  | S8-Changes F2 | board |  |

### M35: person card

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `person.verifiedExplainer` | Has completed a trip on CoUSJ | M35 |  | S8-TripPage F2 | fixed | fixed 05 §13.3. |
| `person.signedInWithUsj` | Signed in with a USJ account | M35 |  | S8-TripPage F2 | fixed | fixed 05 §13.3. |
| `person.drivesThisTrip` | Drives this trip every {{days}} | M35 | {{days}} | S8-TripPage F2 ("every Monday"), S2-Cards ("every Mon · Wed · Fri") | fixed | fixed 05 §13.3; since S0-101 a series has one weekday. |
| `person.actions.report` | Report | M35 |  | S1-People (person card actions) | board |  |
| `person.actions.block` | Block | M35 |  | S1-People (person card actions) | board |  |

### M36, M37: trip day and Navigate

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `tripday.nextStop` | Next stop · {{time}} | M36 (driver) | {{time}} | S9-Day F0 | board |  |
| `tripday.actions.imHere` | I'm here | M36 (driver) |  | S9-Day F0 | board |  |
| `tripday.actions.absent` | Absent | M36 |  | 05 §13.3 | fixed | fixed 05 §13.3; the board draws it with its opening time (next key). |
| `tripday.actions.absentAt` | Absent · {{time}} | M36 (driver) | {{time}} | S9-Day F0 | board | Before it opens (pickup + 5 min). |
| `tripday.actions.navigate` | Navigate | M36 (driver) |  | S9-Day F0 | fixed | fixed 05 §13.3. |
| `tripday.actions.arrived` | Arrived | M36 (driver) |  | 05 §13.3 (S9-Arrival caption "Karim taps Arrived") | fixed | fixed 05 §13.3; the button itself is not drawn. |
| `tripday.actions.iArrived` | I've arrived | M36 (passenger) |  | 05 §13.3 | fixed | fixed 05 §13.3; not drawn. |
| `tripday.actions.driverDidntCome` | Driver didn't come | M36 (passenger) |  | 05 M39 (S9-NoShow caption) | doc | Not drawn as a button. |
| `tripday.actions.startTrip` | Start trip | M36 (driver) |  | 05 M36; named in M08 and M38 copy | doc | Not drawn as a button. |
| `tripday.campusRow` | {{campus}} · about {{time}}, promise {{promise}} | M36 (driver) | {{campus}} {{time}} {{promise}} | S9-Day F1 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `tripday.navigate.title` | Navigate with | M37 |  | S9-Navigate F0 (also the sheet's accessible name) | board |  |
| `tripday.navigate.option.allStops` | Both stops, then {{campusCode}} | M37 | {{campusCode}} | S9-Navigate F0 | board | Drawn for two stops only; one stop and 3 or 4 stops need wording: see notes. |
| `tripday.navigate.option.nextStopOnly` | Next stop only | M37 |  | S9-Navigate F0 | board |  |
| `tripday.navigate.option.otherApp` | Other app | M37 (Android) |  | S9-Navigate F0 | board |  |
| `tripday.navigate.remember` | We'll remember it. You can change it in Settings. | M37 |  | S9-Navigate F0 | board |  |
| `tripday.navigate.privacy` | The stop locations go to the app you choose. | M37 |  | S9-Navigate F0 | board |  |

### M39, M40, M41: no-show, arrival, contest

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `tripday.noShow.driver.title` | Mark {{name}} as absent? | M39 | {{name}} | S9-NoShow F0 (also the sheet's accessible name) | board |  |
| `tripday.noShow.contestWithin` | {{name}} can contest within 24 h. | M39 | {{name}} | S9-NoShow F0; 05 M39 (S0-115) for the passenger's Core sheet | board | Both sheets' Core line; the X6 passenger line adds the refund. |
| `tripday.noShow.driver.confirm` | Mark absent | M39 |  | S9-NoShow F0 | board |  |
| `tripday.noShow.passenger.title` | Report that {{driver}} didn't come? | M39 | {{driver}} | S9-NoShow F1 | board | The board draws "Karim"; the full name wins (conflict 1, fix round 1). |
| `tripday.noShow.passenger.confirm` | Report | M39 |  | S9-NoShow F1 | board |  |
| `arrival.arrivedAt` | Arrived at {{campusCode}} {{time}} | M40 | {{campusCode}} {{time}} | S9-Arrival F0-F1 | board | To-campus only as drawn; its from-campus form is not drawn and no doc words it (notes §4; fix round 2). |
| `arrival.lateMark` | {{minutes}} min after your promise: a late-arrival mark | M40 (driver) | {{minutes}} | S9-Arrival F0 | board | To-campus only: only a trip to a campus has an arrival promise (APP-CONCEPT.md:56), so this line has no from-campus form (fix round 2). |
| `arrival.contestMark` | Contest the mark | M40 (driver) |  | S9-Arrival F0 | board |  |
| `arrival.onTime` | On time | M40 |  | S9-Arrival F1 | board |  |
| `arrival.somethingWrong` | Something's wrong? | M40 (passenger) |  | S9-Arrival F1 | board |  |
| `contest.late.title` | Why were you late? | M41 |  | S9-Arrival F2 | board |  |
| `contest.late.reason.accident` | Accident or emergency | M41 |  | S9-Arrival F2 | board |  |
| `contest.late.reason.roadClosure` | Road closure | M41 |  | S9-Arrival F2 | board |  |
| `contest.late.reason.policeCheck` | Police check | M41 |  | S9-Arrival F2 | board |  |
| `contest.late.reason.other` | Other | M41 |  | S9-Arrival F2 | board |  |
| `contest.note.label` | Anything to add (optional) | M41 |  | S9-Arrival F2 | board |  |
| `contest.moderatorNote` | A moderator decides. Nothing changes until then. | M41 |  | S9-Arrival F2 | board |  |
| `arrival.contestUnderReview` | Under review | M40 (a contested mark) |  | 05 §19.2 arr-02 | doc | The Maestro flow arr-02 (arrival/contest-no-show.yaml) asserts that the contest appears as "Under review". Not drawn. Fix round 1. |

### M14, M42: chats

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `chats.title` | Chats | M14 |  | S10-Chats F0 | board |  |
| `chats.section.active` | Active | M14 |  | S10-Chats F0 | board |  |
| `chats.section.past` | Past | M14 |  | S10-Chats F0 | board |  |
| `chats.row.fromYou` | You: {{message}} | M14 | {{message}} | S10-Chats F0 | board |  |
| `chats.row.readOnly` | Read-only · {{message}} | M14 | {{message}} | S10-Chats F0 | board |  |
| `chats.empty` | No chats yet. A chat opens when a ride is booked. | M14 |  | S10-Chats F2 | board | S2-Welcome drew "...when a driver accepts a request."; S10-Chats (S0-119) is later. |
| `chat.header.trip.to` | {{date}} · To {{campusCode}} {{time}} | M42 | {{date}} {{campusCode}} {{time}} | S10-Conversation F0 | board | Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `chat.header.trip.from` | {{date}} · From {{campusCode}} {{time}} | M42 | {{date}} {{campusCode}} {{time}} | derived from chat.header.trip.to | derived | derived: the from-campus form is not drawn and no doc words it; v1 runs both directions (APP-CONCEPT.md:21). Fix round 2. |
| `chat.header.more.a11y` | More | M42 |  | S10-Conversation F0 | board | The ⋯ menu (Report, Block). |
| `chat.composer.placeholder` | Message | M42 |  | S10-Conversation F0 | board |  |
| `chat.composer.send.a11y` | Send | M42 |  | S10-Conversation F0 | board |  |
| `chat.composer.phoneHint` | Keep the conversation in CoUSJ; you don't need to share your number. | M42 |  | 05 P2 (line 400) | doc | 05 P2's hint when a message looks like a phone number, without its opening "Tip: " (07 §8.3; the same fix as the pin hints, fix round 1). Not drawn. |
| `chat.quickReply.at_pickup` | I'm at the pickup | M42, M36 (passenger) |  | S10-Conversation F0, S9-Day F3 | fixed | fixed 05 §13.4; the key keeps the server code (snake_case, like errors.<code>). |
| `chat.quickReply.at_pickup.driver` | I'm at the pickup point | M42 (driver) |  | 05 §13.4 | fixed | fixed 05 §13.4; not drawn. |
| `chat.quickReply.running_5_late` | 5 min late | M42, M36 |  | S10-Conversation F0, S9-Day F3 | fixed | fixed 05 §13.4. |
| `chat.quickReply.running_10_late` | 10 min late | M42 |  | 05 §13.4 | fixed | fixed 05 §13.4; not drawn. |
| `chat.quickReply.on_my_way` | On my way | M42, M36 |  | S10-Conversation F0, S9-Day F3 | fixed | fixed 05 §13.4. |
| `chat.quickReply.boarded` | I'm in the car | M42 (passenger) |  | 05 §13.4 | fixed | fixed 05 §13.4; not drawn. |
| `chat.quickReply.cant_find_you` | I can't find you | M42 |  | S10-Conversation F0 | fixed | fixed 05 §13.4. |

### M43 and pushes

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `notifications.title` | Notifications | M43 |  | S10-Inbox F0 | board |  |
| `notifications.section.earlier` | Earlier | M43 |  | S10-Inbox F0 | board | The first section is common.day.today. |
| `notifications.request.created.title` | {{name}} asks for a seat | M43 | {{name}} | S10-Inbox F0 | board |  |
| `notifications.reminder.t60.title` | Your ride is in an hour | M43 |  | S10-Inbox F0 | board |  |
| `notifications.reminder.t60.body.to` | Pickup {{from}} – {{to}} with {{driver}} | M43 | {{from}} {{to}} {{driver}} | S10-Inbox F0 | board | The board draws "Karim"; an inbox row names the member in full (05 §4.3 Names, P1; conflict 1, fix round 1). Fix round 2: renamed with ".to" beside its from-campus form (APP-CONCEPT.md:21: both directions). |
| `notifications.reminder.t60.body.from` | Leaves {{campusCode}} {{time}} with {{driver}} | M43 | {{campusCode}} {{time}} {{driver}} | derived from notifications.reminder.t60.body.to | derived | derived: from a campus everyone boards at the campus at the departure time (03:466), so the row takes 05's from-campus line "Leaves CST 17:30" (05:857) with the driver. Fix round 2. |
| `notifications.reminder.t60.body.to.a11y` | Pickup between {{from}} and {{to}} with {{driver}} | M43 | {{from}} {{to}} {{driver}} | 07 §9.2 | derived | derived: the spoken form of notifications.reminder.t60.body.to, written from 07 §9.2's pattern; fix round 1 marked it "doc" by mistake. Renamed with ".to" in fix round 2 (the from-campus row has no range to read). |
| `notifications.trip.edited.title` | {{driver}} changed {{day}}'s trip | M43 | {{driver}} {{day}} | S10-Inbox F0 | board | Same words and placeholder as home.attention.tripChanged and trip.changes.title (fix round 1). |
| `notifications.trip.edited.departure` | Departure {{old}} → {{new}} | M43 | {{old}} {{new}} | S10-Inbox F0 | board |  |
| `notifications.invite.accepted.title` | {{name}} accepted your invite | M43 | {{name}} | S10-Inbox F0 | board |  |
| `notifications.row.unread.a11y` | Unread | M43 |  | S10-Inbox F0 | board |  |
| `notifications.empty` | No notifications yet. | M43 |  | S10-Inbox F2 | board |  |
| `notifications.push.request.accepted.title` | Request accepted | push (lock screen) |  | S10-Push F0 | board | Rendered by the server (03 §3.20: notifications.push.<event>.title). |
| `notifications.push.request.accepted.body` | Your {{day}} {{time}} trip is booked | push | {{day}} {{time}} | S10-Push F0 | board | Rendered by the server; {{day}} is the short weekday ("Mon"). |
| `notifications.push.reminder.t15.title` | Pickup in 15 minutes | push |  | S10-Push F0 | board | Rendered by the server. |
| `notifications.push.reminder.t15.body` | Be at your pickup by {{time}} | push | {{time}} | S10-Push F0 | board | Rendered by the server. |

### M15, M44: profile

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `profile.title` | Profile | M15 |  | S11-Profile F0 | board |  |
| `profile.edit` | Edit profile | M15 |  | S11-Profile F0 | board |  |
| `profile.section.rides` | Your rides | M15 |  | S11-Profile F0 | board | Every row under it is an extra (My cars X1, Ratings X4, Wallet X6): in a Core-only build the group is empty. |
| `profile.section.privacySafety` | Privacy and safety | M15 |  | S11-Profile F0 | board |  |
| `profile.row.privacyCentre` | Privacy centre | M15 |  | S11-Profile F0 | board |  |
| `profile.row.blocked` | Blocked members | M15 |  | S11-Profile F0 | board |  |
| `profile.row.reports` | My reports | M15 |  | S11-Profile F0 | board |  |
| `profile.section.app` | App | M15 |  | S11-Profile F0 | board |  |
| `profile.row.settings` | Settings | M15 |  | S11-Profile F0 | board |  |
| `profile.edit.title` | Edit profile | M44 |  | S11-Profile F2, S3-Shell F5 | board |  |
| `profile.edit.fromUsj` | From your USJ account | M44 |  | S11-Profile F2 | board |  |
| `profile.edit.field.fullName` | Full name | M44 |  | S11-Profile F2 | board |  |
| `profile.edit.field.email` | USJ e-mail | M44 |  | S11-Profile F2 | board |  |
| `profile.edit.ridesSection` | Your rides · only you see these | M44 |  | S11-Profile F2 | board |  |
| `profile.edit.field.home` | Home | M44 |  | S11-Profile F2 | board | The member's home point (the same word as the Home tab). |

### M64, M66, M67: settings, legal, help

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `settings.title` | Settings | M64 |  | S11-Settings F0 | board |  |
| `settings.section.phone` | On this phone | M64 |  | S11-Settings F0 | board |  |
| `settings.notifications` | Notifications | M64 |  | S11-Settings F0 | board |  |
| `settings.state.on` | On | M64 |  | S11-Settings F0 | board | The phone's permission state; "Off" is not drawn. |
| `settings.location` | Location | M64 |  | S11-Settings F0 | board |  |
| `settings.location.whileUsing` | While using the app | M64 |  | S11-Settings F0 | board | Other permission states are not drawn. |
| `settings.navigationApp` | Navigation app | M64 |  | S11-Settings F0 | board |  |
| `settings.language` | Language | M64 |  | S11-Settings F0 | board |  |
| `settings.language.value` | English · More languages later | M64 |  | S11-Settings F0 | board |  |
| `settings.section.about` | About CoUSJ | M64 |  | S11-Settings F0 | board |  |
| `settings.about.title` | About | M64, M66b |  | S11-Settings F0 | board | Already in packages/i18n/en.json with this value. |
| `settings.about.subtitle` | Version {{version}} · licences · map credits | M64 | {{version}} | S11-Settings F0 | board |  |
| `help.title` | Help & contact | M67 |  | S11-Settings F2 | board |  |
| `help.questions` | Questions | M67 |  | S11-Settings F2 | board |  |
| `help.q.howRideWorks` | How does a ride work? | M67 |  | S11-Settings F2 | board | The answers are not drawn. |
| `help.q.whoSeesHome` | Who can see where I live? | M67 |  | S11-Settings F2 | board |  |
| `help.q.canCancel` | Can I cancel a ride? | M67 |  | S11-Settings F2 | board |  |
| `help.q.driverNoShow` | What if my driver doesn't come? | M67 |  | S11-Settings F2 | board |  |
| `help.q.requestDeclined` | Why was my request declined? | M67 |  | S11-Settings F2 | board |  |
| `help.q.stopOffering` | How do I stop offering rides? | M67 |  | S11-Settings F2 | board |  |
| `help.contactSupport` | Contact support | M67 |  | S11-Settings F2 | board |  |
| `help.reportProblem` | Report a problem with the app | M67 |  | S11-Settings F2 | board |  |

### M58 to M61: privacy centre

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `privacy.title` | Privacy centre | M58 |  | S11-Privacy F0 | board |  |
| `privacy.row.whatWeKeep` | What CoUSJ keeps about you | M58 |  | S11-Privacy F0 | board |  |
| `privacy.section.choices` | Your choices | M58 |  | S11-Privacy F0 | board |  |
| `privacy.row.consents` | Consents | M58 |  | S11-Privacy F0 | board |  |
| `privacy.row.contactDpo` | Contact the data-protection contact | M58 |  | S11-Privacy F0 | board |  |
| `privacy.consents.title` | Consents | M59 |  | S11-Privacy F4 | board |  |
| `privacy.consents.accepted` | Accepted v{{version}} · {{date}} | M59 | {{version}} {{date}} | S11-Privacy F4 | board |  |
| `privacy.consents.read` | Read v{{version}} · {{date}} | M59 | {{version}} {{date}} | S11-Privacy F4 | board |  |
| `privacy.consents.locationPins` | Location for pins | M59 |  | S11-Privacy F4 | board |  |
| `privacy.consents.location.whileUsing` | Allowed while using · Open settings | M59 |  | S11-Privacy F4 | board |  |
| `privacy.consents.live` | Live location sharing | M59 |  | S11-Privacy F4 | board |  |
| `privacy.consents.live.given` | Needed to offer rides · given {{date}} | M59 | {{date}} | S11-Privacy F4 | board |  |
| `privacy.consents.notifications` | Notifications | M59 |  | S11-Privacy F4 | board |  |
| `privacy.consents.notifications.on` | On · Open settings | M59 |  | S11-Privacy F4 | board |  |
| `privacy.delete.title` | Delete my account | M61 |  | S11-Privacy F2 | board |  |
| `privacy.delete.settleFirst` | Settle these first | M61 |  | S11-Privacy F2 | board | S0-143 (Fri 16 Oct) says deletion can always be started and M61 is redrawn before B43. |
| `privacy.delete.settle.seat` | Your seat on {{day}} {{time}} | M61 | {{day}} {{time}} | S11-Privacy F2 | board |  |
| `privacy.delete.settle.cancel` | Cancel | M61 |  | S11-Privacy F2 | board | Cancels that seat (not "close the sheet"). |
| `privacy.delete.whatHappens` | What happens | M61 |  | S11-Privacy F2 | board |  |
| `privacy.delete.deleted` | Deleted: your profile, photo, cars, home, consents and messages. | M61 |  | S11-Privacy F2 | board |  |
| `privacy.delete.reportsKept` | Reports under review are kept without your name, as the law requires. | M61 |  | S11-Privacy F2 | board |  |
| `privacy.delete.typeEmail` | Type your USJ e-mail to confirm | M61 |  | S11-Privacy F2 | board |  |
| `privacy.delete.confirm` | Delete my account | M61 |  | S11-Privacy F2 | board |  |

### M62, M63: report and block

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `report.title` | Report {{name}} | M62 | {{name}} | S11-Safety F1 | board |  |
| `report.question` | What happened? | M62 |  | S11-Safety F1 | board |  |
| `report.category.unsafeDriving` | Unsafe driving | M62 |  | S11-Safety F1 | board |  |
| `report.category.harassment` | Harassment or threats | M62 |  | S11-Safety F1 | board |  |
| `report.category.inappropriateMessages` | Inappropriate messages | M62 |  | S11-Safety F1, F3 (the second sheet's title) | board |  |
| `report.category.askedForCash` | Asked for cash or more money | M62 |  | S11-Safety F1 | board |  |
| `report.category.charter` | Didn't respect the charter | M62 |  | S11-Safety F1 | board |  |
| `report.category.fakeProfile` | Fake profile | M62 |  | S11-Safety F1 | board |  |
| `report.category.other` | Other | M62 |  | S11-Safety F1 | board |  |
| `report.details.label` | Add details (optional) | M62 |  | S11-Safety F3 | board |  |
| `report.alsoBlock` | Also block {{name}} | M62 | {{name}} | S11-Safety F3 | board | The board draws "Karim" and 05 M62 (S0-127) writes "<first name>"; the full name wins (APP-CONCEPT §2; conflict 1, fix round 1). |
| `report.moderatorNote` | A moderator reviews every report. {{name}} isn't told who reported. | M62 | {{name}} | S11-Safety F3 | board | The board draws "Karim"; the full name wins (conflict 1, fix round 1). |
| `report.send` | Send report | M62 |  | S11-Safety F3 | board |  |
| `block.title` | Block {{name}}? | M63 | {{name}} | S11-Safety F7 | board |  |
| `block.body` | You won't see each other's trips, requests or messages. Your trip together on {{date}} {{time}} will be cancelled, with no penalty for either of you. | M63 | {{date}} {{time}} | S11-Safety F7 | board | Drawn for one shared trip; none or several are not drawn. |
| `block.confirm` | Block | M63 |  | S11-Safety F7 | board |  |

## 6. Drawn text that is not a key

### Data (becomes a placeholder)

| What it is | Examples drawn |
|---|---|
| {{amount}} (lib/money.ts; X3/X6) | "$1.65" |
| {{time}} (lib/time.ts, 24 h, Asia/Beirut) | "06:02", "06:39", "07:05", "07:12", "07:24", "07:25", "07:30", "07:31", and 13 more |
| a time range written by lib/time.ts's helper ({{from}} – {{to}} with thin spaces; 05 §13.3 leaves open which key holds it) | "07:24 – 07:28", "07:39 – 07:43", "07:49 – 07:53", "07:50 – 07:54" |
| {{count}}, a badge, a step or stop number, a stepper value or an emergency number | "1", "112", "125", "140", "2", "3" |
| {{name}} / {{driver}} (a fictitious persona; a given name drawn alone becomes the full name, conflict 1) | "(name) Karim Haddad", "Elie Nassar", "Georges Abi Nader", "Karim", "Karim Haddad", "Maya Khoury", "Rami Fares", "Rami Khalil", and 1 more |
| {{place}} / {{area}} (a pin label or a named place) | "Achrafieh", "Achrafieh, Sassine", "Gemmayzeh", "Gemmayzeh, near the stairs", "Jal el Dib, by the bus stop", "Jal el Dib, near Sagesse school", "Jal el Dib, near the school", "Mar Mikhael", and 3 more |
| the campus's area line (campuses table) | "Beirut, Achrafieh", "Beirut, Adliyeh", "Beirut, Mar Mikhael", "Beirut, Ras El Nabaa", "Bramieh, Saida", "Hazerta, Zahlé", "Mar Roukoz, Dekwaneh", "Ras Maska, Koura", and 1 more |
| {{campus}} (campuses.short_name or code) | "CFDSS Huvelin", "CIS Innovation & Sport", "CLN Ras Maska", "CLS Bramieh, Saida", "CSH Humanities", "CSM", "CSM Medical Sciences", "CST Mar Roukoz", and 2 more |
| avatar initials, derived from {{name}} (decorative) | "EN", "GA", "KH", "MK", "NS", "RF", "RK", "RS" |
| the member's faculty, from the faculties list | "ESIB · Faculty of Engineering" |
| {{date}} as a short weekday in the chat and inbox lists (lib/time.ts) | "Fri", "Sun" |
| {{date}} (lib/time.ts, "Mon 12 Oct") | "Fri 9 Oct", "Mon 12 Oct", "Tue 13 Oct" |
| the navigation app's own name (not translated) | "Google Maps", "Waze" |
| {{car}} (X1 car data) | "Grey Kia Picanto", "Toyota Yaris", "Toyota Yaris · Grey", "White Kia Picanto · 4 seats" |
| {{message}} (a member's message) | "Hi Karim, I'll be at the bus stop in Jal el Dib.", "I'll be at the bus stop at 07:40", "I’m at the gate, 2 min", "Perfect, see you tomorrow!" |
| example input in the note field ({{note}}) | "I'll wait by the pharmacy on the corner." |
| {{email}} (fictitious .test address) | "maya.khoury@net.demo.usj.test" |

### Phone and lock-screen chrome, map credit

| What it is | Examples drawn |
|---|---|
| phone status bar or lock-screen clock (OS) | "7:12", "7:25", "9:41" |
| S2-Logo: app names on a mocked home screen (the app's display name is app.json, not i18n) | "(name) CoUSJ", "Calendar", "CoUSJ", "Notes", "Weather" |
| lock-screen date and notification header (OS: app name and time) | "CoUSJ · 06:02", "CoUSJ · 07:24", "CoUSJ · now", "Mon, 12 Oct", "Monday 12 October", "now" |
| the map credit drawn by MapLibre's AttributionControl from the style (07 §6.1); not translated | "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" |
| the dot between the sign-in links (decorative) | "·" |

### Board notes inside a frame

| What it is | Examples drawn |
|---|---|
| S2-Welcome keyline measurements (and the same numbers elsewhere are counts) | "12", "16", "20", "24", "8", "nav 24" |
| S2-Logo brand specimens | "(name) C road (fallback)", "(name) CoUSJ app icon" |
| the board's description of a map picture; maps are not accessible (05 §14), the StopList or the headline carries the meaning | "(name) Map in style D: the route to CST Mar Roukoz, my teal pickup pin with the chip You, 07:41", "(name) Map of Beirut with the USJ campuses: CFDSS Huvelin, CSM, CSH and CIS on Rue de Damas, CST Mar Roukoz" |
| S2-Buttons specimen captions | "At a larger phone text size (about 130 %)", "The longest label (welcome, M02)" |
| board tag inside the frame, not app copy | "X7" |

### Superseded copy (a later decision replaced it)

| Why | Examples drawn |
|---|---|
| S2-Buttons specimen (S0-60); M29 and M20 wording since S0-102/S0-107/S0-108 ("Asks for a seat ·", "Adds 3 min ·", "Publish") | "+3 min for you · at CST about 07:47", "Mon 12 Oct · leaves 07:30 · 3 seats", "Publish trip", "Wants a seat · near Dbayeh" |
| the range without spaces (S2-Cards, S0-58), replaced by thin spaces (S0-63) | "07:39–07:43", "07:40–07:44", "07:46–07:50", "07:50–07:54" |
| S3-Forms stepper helper; not on M19 (S7-Seats, S0-102) | "1 to 4" |
| S3-Forms; M19 and M30 read "One seat less" (see the conflicts) | "(name) One seat fewer" |
| S3-Forms stepper name; M19 and M30 read "Seats, 3" (S0-102, S0-111) | "(name) Seats, 3 of 4" |
| S2-Welcome link; "Community charter" since S0-76 | "Charter" |
| S2-IconTiles specimen rows (S0-52 decided the tile, not the copy); no current screen uses them | "Drive and share the cost", "Rana Saad invited you", "Trips, requests, messages", "Wed 7 Oct · leaves 07:15" |
| S3-Forms specimen; M06 reads "I'm 18 or older" (S0-78) | "I am 18 or older" |
| S3-Messages / S3-States (S0-67, S0-70) bar button; "Message {{driver}}" since S0-110 | "Message the driver" |
| S3-Forms weekday chips; the WeekdayPicker was retired (S0-90, S0-101) | "Mon", "Sat", "Thu", "Tue", "Wed" |
| S3-Shell (S0-62) Trips-tab card title; the Trips tab became rows by day (S0-69, S8-Trips) | "Mon 12 Oct · to CST Mar Roukoz", "Wed 14 Oct · to CST Mar Roukoz" |
| S2-Cards "Expired" specimen's secondary line (format older than S0-69's rows) | "Mon 5 Oct · leaves 07:30" |
| S2-Welcome empty state; S10-Chats (S0-119) reads "...when a ride is booked." | "No chats yet. A chat opens when a driver accepts a request." |
| S3-Forms field label; M27 says "Note to the driver (optional)" (S0-95) | "Note for the driver" |
| S2-IconTiles / S2-Welcome link; the sign-in links read "Privacy notice" since S0-76 | "Privacy" |
| S7-Route (S0-100); S0-101 the same day: "Every Monday · holidays are skipped" | "Repeats every Monday until you stop it" |
| S3-MapSheet / S3-Messages (S0-66, S0-67) row; S8-TripPage (S0-110) draws no Report row and S0-127 puts Report in the chat's ⋯ menu and on the person card (fix round 1: the key trip.actions.report was dropped) | "Report trip" |
| the ranking line, retired by S0-94 | "Tomorrow · least detour first, then nearest time" |
| dropped from M02 by S0-75 (the button keeps the hint "Opens your browser") | "You'll continue on the USJ Microsoft sign-in page" |
| the word after the range on the card, replaced by the "Pickup" label (S0-65); 05 §13.3 keeps trip.pickupRange for the open lines | "pickup" |

### Legal-document text (versioned; not in the draft)

| Suggested owner key | Text | Screen | Source |
|---|---|---|---|
| onboarding.charter (terms@v1), point 1 | 1. CoUSJ is for sharing the cost of trips to and from USJ campuses, never for profit. | M06 | S4-FirstRun F0 |
| onboarding.charter (terms@v1), point 2 | 2. No cash changes hands in the car. | M06 | S4-FirstRun F0 |
| onboarding.charter (terms@v1), point 3 | 3. Respect everyone. Harassment leads to suspension. | M06 | S4-FirstRun F0 |
| onboarding.charter (terms@v1), point 4 | 4. Keep chats in the app. | M06 | S4-FirstRun F0 |
| onboarding.charter (terms@v1), point 5 | 5. Report problems from the trip page. | M06 | S4-FirstRun F0 |
| onboarding.charter (terms@v1), point 6 | 6. A driver's position is shown to booked passengers only during the trip. | M06 | S4-FirstRun F0 |
| onboarding.privacy_summary (privacy@v2), "in short" | We sign you in with your USJ Microsoft account and keep only what CoUSJ needs to run your trips. The notice says what we collect, why, for how long, and your rights. | M06 | S4-FirstRun F0 |
| privacy notice (M66), heading | What CoUSJ keeps | M66 | S11-Settings F4 |
| privacy notice (M66), body | Your name and faculty from your USJ account, the trips you offer or book, and the points you choose for pickups. | M66 | S11-Settings F4 |
| privacy notice (M66), heading | Who sees what | M66 | S11-Settings F4 |
| privacy notice (M66), body | People searching see an approximate area. Only the people you ride with see your exact point and your full name. | M66 | S11-Settings F4 |
| privacy notice (M66), heading | How long we keep it | M66 | S11-Settings F4 |
| privacy notice (M66), body | Trip details are deleted after a set time. You can download or delete your data in the Privacy centre. | M66 | S11-Settings F4 |
| 08 §20.8 onboarding.charter (terms@v1), as written in 08 | Key rules: carpooling here is cost sharing between members, not a taxi service: you join trips that drivers already make to or from a USJ campus, and no driver is ever sent to fetch anyone; be respectful; no harassment; don't record or share another member's position, route or pickup point; report problems in the app; misuse leads to a warning, a suspension or a ban. | M06 | 08 §20.8 (not drawn) |

### Extras drawn on Core boards

The 43 lines of X1-X7 drawn on the S1-S11 boards (the car, the cost share, ratings, Emergency, the wallet, saved rides, instant booking) are keyed in `en.draft.extras.json` (section 7).

## 7. Extras X1-X7 (`en.draft.extras.json`)

From the S12 boards (S12-Cars X1, S12-Price X3, S12-Ratings X4, S12-Wallet X6, S12-Comforts X7), S11-Safety's Emergency page (X5) and the extras' parts of the Core boards. Each extra stays behind its feature flag; these keys join `en.json` with the extra's first code.

### X1 photo and car

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trip.driverRow.car` | {{colour}} {{model}} | X1 · M26, M36 peek driver row | {{colour}} {{model}} | S3-MapSheet F0, S1-People ("Grey Kia Picanto") | board | Before booking: model and colour only (P4). Not on M23's cards: S0-58 took the car off the TripCard (00-DESIGN-INDEX line 486), so M23 was dropped from the screens (fix round 1). |
| `trip.driverRow.car.verified.a11y` | {{name}}, Verified, drives a {{car}} | X1 · M26, M36 peek | {{name}} {{car}} | S1-People read-aloud note ("…, Verified, drives a Grey Kia Picanto. Opens the person card.") | board | For a member with the mark. The hint "Opens the person card" is person.open.a11yHint, read as the hint, not folded into the name (fix round 1). |
| `trip.driverRow.car.a11y` | {{name}}, drives a {{car}} | X1 · M26, M36 peek | {{name}} {{car}} | derived from the S1-People read-aloud note | derived | derived: a member without the mark gets no word in its place (07 §9.2, S0-35), as trip.card.driver.a11y does in Core. Fix round 1. |
| `person.car` | {{model}} · {{colour}} | X1 · M35 | {{model}} {{colour}} | S8-TripPage F2 ("Toyota Yaris · Grey") | board | The driver row puts the colour first ("Grey Kia Picanto"); the person card puts it last. |
| `publish.seats.car.default` | {{colour}} · your default car | X1 · M19 | {{colour}} | S7-Seats F0 | board |  |
| `profile.row.cars` | My cars | X1 · M15 |  | S11-Profile F0 | board |  |
| `profile.edit.changePhoto` | Change photo | X1 · M44 |  | S11-Profile F2 | board |  |
| `profile.edit.field.car` | Car | X1 · M44 |  | S11-Profile F2 | board |  |
| `profile.edit.car.value_one` | {{colour}} {{model}} · {{count}} seat | X1 · M44 | {{colour}} {{model}} {{count}} | S11-Profile F2 | derived | derived. |
| `profile.edit.car.value_other` | {{colour}} {{model}} · {{count}} seats | X1 · M44 | {{colour}} {{model}} {{count}} | S11-Profile F2 ("White Kia Picanto · 4 seats") | board |  |
| `vehicles.title` | My cars | X1 · M46 |  | S12-Cars F0 | board |  |
| `vehicles.row.detail` | {{colour}} · {{plate}} | X1 · M46 | {{colour}} {{plate}} | S12-Cars F0 ("White · B 123456") | board |  |
| `vehicles.default` | Default | X1 · M46 |  | S12-Cars F0 | board |  |
| `vehicles.add` | Add a car | X1 · M46 |  | S12-Cars F0 | board |  |
| `vehicles.limit` | Up to 3 cars. The default one fills in Offer a ride. | X1 · M46 |  | S12-Cars F0 | board |  |
| `vehicles.form.model` | Make and model | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.form.year` | Year | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.form.colour` | Colour | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.form.plate` | Plate | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.form.plateHint` | Only your booked passengers see the plate. | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.form.notListed` | My model isn't listed | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.form.default` | Default car | X1 · M47 |  | S12-Cars F2 | board |  |
| `vehicles.colour.white` | White | X1 · M46, M47 |  | S12-Cars F0, F2 | board | Colour names are copy from a fixed list (only White and Grey are drawn). |
| `vehicles.colour.grey` | Grey | X1 · M19, M20, M46 |  | S7-Seats F1, S12-Cars F0 | board |  |
| `profile.photo.title` | Profile photo | X1 · M45 |  | S12-Cars F4 | board |  |
| `profile.photo.take` | Take a photo | X1 · M45 |  | S12-Cars F4 | board |  |
| `profile.photo.choose` | Choose from your photos | X1 · M45 |  | S12-Cars F4 | board |  |
| `profile.photo.remove` | Remove photo | X1 · M45 |  | S12-Cars F4 | board |  |
| `profile.photo.hint` | A clear photo of your face helps your co-riders recognise you. | X1 · M45 |  | S12-Cars F4 | board | 08 §20.8 has a different photo.explainer text. |

### X3 cost share and Impact USJ

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `pricing.share.label` | Your share | X3 |  | 05 §13.3 | fixed | fixed 05 §13.3; not drawn (the boards say "per seat" and "Price per seat"). |
| `money.perSeat` | {{amount}} per seat | X3 · M19, M29, M57 | {{amount}} | S7-Seats F0, S8-Accept F1, S12-Price F0 | board |  |
| `publish.seats.price.dropsHint` | Drops as more join | X3 · M19 |  | S7-Seats F0 | board |  |
| `publish.seats.price.title` | Share per seat | X3 · M19 sheet |  | S7-Seats F2 (also the sheet's accessible name) | board | The board says "Price per seat"; 07 §8.2/§8.3 refuse "price" (a cost share, Law 243/2012), so the recommended "Share per seat" (fix round 1). The key keeps the word "price": keys are free (07 §8.3). |
| `publish.seats.price.suggested_one` | Suggested {{amount}} with {{count}} passenger. It drops as more join. | X3 · M19 sheet | {{amount}} {{count}} | S7-Seats F2 | board |  |
| `publish.seats.price.suggested_other` | Suggested {{amount}} with {{count}} passengers. It drops as more join. | X3 · M19 sheet | {{amount}} {{count}} | S7-Seats F2 | derived | derived. |
| `publish.seats.price.yours` | Your share (up to {{amount}}) | X3 · M19 sheet | {{amount}} | S7-Seats F2 | board | The board says "Your price (up to $1.65)"; the recommended "Your share" (07 §8.2 "Cost share, your share"; fix round 1). |
| `publish.seats.price.free` | Free | X3 · M19 sheet |  | S7-Seats F2 | board |  |
| `pricing.howCalculated` | How is this calculated? | X3 · M19 sheet, M57 |  | S7-Seats F2, S12-Price F0 | board |  |
| `publish.review.seatsWithShare_one` | {{count}} seat · {{amount}} per seat | X3 · M20 | {{count}} {{amount}} | S7-Seats F1 | derived | derived. |
| `publish.review.seatsWithShare_other` | {{count}} seats · {{amount}} per seat | X3 · M20 | {{count}} {{amount}} | S7-Seats F1, S7-Published F2 | board |  |
| `pricing.receipt.trip` | {{date}} · To {{campusCode}} | X3 · M57 | {{date}} {{campusCode}} | S12-Price F0 ("Mon 12 Oct · To CST") | board |  |
| `pricing.receipt.times` | {{departure}} → {{arrival}} | X3 · M57 | {{departure}} {{arrival}} | S12-Price F0 | board |  |
| `pricing.receipt.driverCar` | {{name}} · {{model}} | X3 · M57 | {{name}} {{model}} | S12-Price F0 | board |  |
| `pricing.row.distance` | Distance | X3 · M57 |  | S12-Price F0 | board |  |
| `pricing.row.fuelUse` | Fuel use | X3 · M57 |  | S12-Price F0 | board |  |
| `pricing.row.fuelUse.value` | {{litres}} L / 100 km | X3 · M57 | {{litres}} | S12-Price F0 | board |  |
| `pricing.row.fuelPrice` | Fuel price | X3 · M57 |  | S12-Price F0 | board | Allowed: "fuel price" is the pattern's exception. |
| `pricing.row.fuelPrice.source` | Official fuel price, {{date}} | X3 · M57 | {{date}} | S12-Price F0 | board | The board says "Official price, {{date}}"; "fuel price" is the pattern's own exception (banned-words.json), so the recommended wording passes (fix round 1). |
| `pricing.row.fuelPrice.value` | {{amount}} LBP/L | X3 · M57 | {{amount}} | S12-Price F0 | board |  |
| `pricing.row.traffic` | Peak-hour traffic | X3 · M57 |  | S12-Price F0 | board |  |
| `pricing.row.traffic.hint` | Cars use more fuel in traffic | X3 · M57 |  | S12-Price F0 | board |  |
| `pricing.row.traffic.value` | +{{percent}}% | X3 · M57 | {{percent}} | S12-Price F0 | board |  |
| `pricing.row.sharedBy` | Shared by | X3 · M57 |  | S12-Price F0 | board |  |
| `pricing.row.sharedBy.detail_one` | {{count}} passenger, the driver counts ½ | X3 · M57 | {{count}} | S12-Price F0 | board |  |
| `pricing.row.sharedBy.detail_other` | {{count}} passengers, the driver counts ½ | X3 · M57 | {{count}} | S12-Price F0 | derived | derived. |
| `pricing.row.sharedBy.value` | {{shares}} shares | X3 · M57 | {{shares}} | S12-Price F0 ("1.5 shares") | board | A decimal count, so no plural forms. |
| `pricing.row.perSeat` | Per seat | X3 · M57 |  | S12-Price F0 | board |  |
| `pricing.footer` | The driver can lower it or make it free, never raise it. It drops as more passengers join. | X3 · M57 |  | S12-Price F0 | board |  |
| `profile.impact.title` | Your impact | X3 · M15 Impact |  | S12-Price F2 | board |  |
| `profile.impact.ridesShared` | rides shared | X3 · Impact |  | S12-Price F2 | board | A label under a big number ("14"); for one ride it needs a singular form. |
| `profile.impact.kmShared` | shared | X3 · Impact |  | S12-Price F2 | board | Under "286 km". |
| `profile.impact.co2Saved` | CO₂ saved | X3 · Impact |  | S12-Price F2 | board |  |
| `profile.impact.fuelShared` | fuel shared | X3 · Impact |  | S12-Price F2 | board | Under "$23". |
| `profile.impact.usj.title` | All of USJ this semester | X3 · Impact |  | S12-Price F2 | board |  |
| `profile.impact.estimateNote` | Estimated from each ride's distance and car. | X3 · Impact |  | S12-Price F2 | board |  |

### X4 ratings and reliability

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `trip.reliability.title` | Reliability | X4 · M26, M49 |  | S3-MapSheet F0, S12-Ratings F2 | board |  |
| `trip.reliability.line` | $t(trip.reliability.lateCancellations, {"count": {{lateCancellations}}}) · $t(trip.reliability.noShows, {"count": {{noShows}}}) · $t(trip.reliability.lateArrivals, {"count": {{lateArrivals}}}) | X4 · M26 | {{lateCancellations}} {{noShows}} {{lateArrivals}} | S3-MapSheet F0 ("0 late cancellations · 1 no-show · 0 late arrivals") | board | Three counts: i18next nesting. The counts moved from reliability.* to trip.reliability.* ("reliability" is no namespace in 05; fix round 1). |
| `trip.reliability.lateCancellations_one` | {{count}} late cancellation | X4 | {{count}} | S1-People ("1 late cancellation") | board |  |
| `trip.reliability.lateCancellations_other` | {{count}} late cancellations | X4 | {{count}} | S3-MapSheet F0 | board |  |
| `trip.reliability.noShows_one` | {{count}} no-show | X4 | {{count}} | S3-MapSheet F0 | board |  |
| `trip.reliability.noShows_other` | {{count}} no-shows | X4 | {{count}} | S1-People | board |  |
| `trip.reliability.lateArrivals_one` | {{count}} late arrival | X4 | {{count}} | derived | derived | derived. |
| `trip.reliability.lateArrivals_other` | {{count}} late arrivals | X4 | {{count}} | S3-MapSheet F0 | board |  |
| `arrival.ratePassengers` | Rate your passengers | X4 · M40 |  | S9-Arrival F0 | board |  |
| `arrival.rateDriver` | Rate {{driver}} | X4 · M40 | {{driver}} | S9-Arrival F1 | board | The board draws "Rate Karim"; 05 M40 writes "Rate Karim Haddad": the full name (conflict 1, fix round 1). |
| `profile.row.ratings` | Ratings & reliability | X4 · M15 |  | S11-Profile F0 | board |  |
| `ratings.rate.skip` | Skip | X4 · M48 |  | S12-Ratings F0 | board |  |
| `ratings.rate.title` | How was your ride with {{name}}? | X4 · M48 | {{name}} | S12-Ratings F0 | board | The board draws "Karim"; the full name wins (conflict 1, fix round 1). |
| `ratings.rate.stars.a11y` | Stars | X4 · M48 |  | S12-Ratings F0 (radio group name) | board |  |
| `ratings.rate.star.a11y_one` | {{count}} star | X4 · M48 | {{count}} | S12-Ratings F0 | board |  |
| `ratings.rate.star.a11y_other` | {{count}} stars | X4 · M48 | {{count}} | S12-Ratings F0 | board |  |
| `ratings.rate.wentWell` | What went well? | X4 · M48 |  | S12-Ratings F0 | board |  |
| `ratings.rate.tag.punctual` | Punctual | X4 · M48, M49 |  | S12-Ratings F0 | board |  |
| `ratings.rate.tag.safeDriving` | Safe driving | X4 · M48, M49 |  | S12-Ratings F0 | board |  |
| `ratings.rate.tag.friendly` | Friendly | X4 · M48, M49 |  | S12-Ratings F0 | board |  |
| `ratings.rate.tag.cleanCar` | Clean car | X4 · M48, M49 |  | S12-Ratings F0 | board |  |
| `ratings.rate.done` | Done | X4 · M48 |  | S12-Ratings F0 | board |  |
| `ratings.mine.title` | Ratings & reliability | X4 · M49 |  | S12-Ratings F2 | board |  |
| `ratings.mine.count_one` | {{count}} rating | X4 · M49 | {{count}} | S12-Ratings F2 | derived | derived. |
| `ratings.mine.count_other` | {{count}} ratings | X4 · M49 | {{count}} | S12-Ratings F2 | board |  |
| `ratings.mine.wentWell` | What went well | X4 · M49 |  | S12-Ratings F2 | board | The page's header has no question mark. |
| `ratings.mine.reliability.lateCancellations` | Late cancellations | X4 · M49 |  | S12-Ratings F2 | board |  |
| `ratings.mine.reliability.noShows` | No-shows | X4 · M49 |  | S12-Ratings F2 | board |  |
| `ratings.mine.reliability.lateArrivals` | Late arrivals | X4 · M49 |  | S12-Ratings F2 | board |  |

### X5 emergency

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `emergency.title` | Emergency | X5 · M50, M10, M36 |  | S11-Safety F4, S4-Blocked F0 | fixed | fixed 05 §13.3 (« Urgence »). |
| `emergency.button.a11y` | Emergency | X5 · M36, M26 |  | S9-Day F2 (the red round button on the map) | board | Drawn on M36 (S0-113); 05 M50 is reached from Trip detail (M26) too, so the entry is shared. |
| `emergency.police` | Police | X5 · M50 |  | S11-Safety F4 | board |  |
| `emergency.redCross` | Red Cross | X5 · M50 |  | S11-Safety F4 | board |  |
| `emergency.civilDefence` | Civil Defence | X5 · M50 |  | S11-Safety F4 | board |  |
| `emergency.call.a11y` | Call {{service}}, {{number}} | X5 · M50 | {{service}} {{number}} | S11-Safety F4 ("Call Police, 112") | board |  |
| `emergency.share` | Share trip details | X5 · M50 |  | S11-Safety F4 | board |  |
| `emergency.footer` | CoUSJ does not monitor trips. In danger, call {{number}}. | X5 · M50 | {{number}} | S11-Safety F4 | board | A sensitive text for the D11 review (the Emergency footer). |
| `settings.emergencyNumbers` | Emergency numbers | X5 · M64 |  | S11-Settings F0 | board |  |

### X6 wallet (MockWallet, TEST MODE)

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `wallet.testMode.banner` | TEST MODE: fictitious money. No real payment happens. | X6 · M31, every wallet screen |  | S3-Messages F0 (draws "...No real payments.") | fixed | fixed 05 §13.3 wins over the board's "No real payments."; 08 §20.8 wallet.test_mode is a third, longer text. |
| `cancel.seat.lateFee` | Departure is less than 2 hours away, so a late cancellation fee of {{amount}} applies. {{driver}} will be notified. | X6 · M31 | {{amount}} {{driver}} | S3-Messages F0 | fixed | fixed 05 §13.3. |
| `arrival.payout.driver` | {{amount}} comes to you at {{time}} | X6 · M40 | {{amount}} {{time}} | S9-Arrival F0 ("$3.30 (test) comes to you at 09:12") | board | {{amount}} carries "(test)" under MockWallet (05 §4.3). |
| `arrival.payout.passenger` | Your {{amount}} goes to {{driver}} at {{time}} | X6 · M40 | {{amount}} {{driver}} {{time}} | S9-Arrival F1 | board | The board draws "Karim"; 05 M40 writes "goes to Karim Haddad": the full name (conflict 1, fix round 1). |
| `tripday.noShow.passenger.bodyRefund` | You're refunded in full. {{driver}} can contest within 24 h. | X6 · M39 | {{driver}} | S9-NoShow F1 | board | 05 M39 (S0-115): the Core sheet drops the first sentence (tripday.noShow.contestWithin). The board draws "Karim"; the full name wins (conflict 1, fix round 1). |
| `cancel.trip.noticeRefund_one` | {{count}} passenger will be told and fully refunded. | X6 · M31 (driver) | {{count}} | S8-Changes F1 | derived | derived. With the wallet only (conflict 21); without X6 the sheet uses cancel.trip.notice. Fix round 1. |
| `cancel.trip.noticeRefund_other` | {{count}} passengers will be told and fully refunded. | X6 · M31 (driver) | {{count}} | S8-Changes F1 ("2 passengers will be told and fully refunded.") | board | The board's line, moved here from Core: refunds exist only with X6 (S0-58; conflict 21). Fix round 1. |
| `profile.row.wallet` | Wallet | X6 · M15 |  | S11-Profile F0 | board |  |
| `wallet.title` | Wallet | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.testMode.badge` | TEST MODE | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.testMode.short` | TEST MODE · no real money | X6 · M52 |  | S12-Wallet F2 | board |  |
| `wallet.balance` | Balance | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.held` | {{amount}} held for {{day}}'s ride | X6 · M51 | {{amount}} {{day}} | S12-Wallet F0 | board |  |
| `wallet.actions.topUp` | Top up | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.actions.withdraw` | Withdraw | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.actions.history` | History | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.history.thisWeek` | This week | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.history.lastWeek` | Last week | X6 · M51 |  | S12-Wallet F0 | board |  |
| `wallet.entry.ride` | Ride with {{name}} | X6 · M51, M55 | {{name}} | S12-Wallet F0 | board |  |
| `wallet.entry.topUp` | Top-up | X6 · M51, M55 |  | S12-Wallet F0 | board |  |
| `wallet.topUp.question` | How much? | X6 · M52 |  | S12-Wallet F2 | board |  |
| `wallet.topUp.other` | Other amount | X6 · M52 |  | S12-Wallet F2 | board |  |
| `wallet.topUp.limit` | You can add up to {{amount}}. | X6 · M52 | {{amount}} | S12-Wallet F2 | board |  |
| `wallet.topUp.continue` | Continue | X6 · M52 |  | S12-Wallet F2 | board |  |
| `wallet.withdraw.available` | {{amount}} available | X6 · M56 | {{amount}} | S12-Wallet F4 | board |  |
| `wallet.withdraw.bankAccount` | Bank account | X6 · M56 |  | S12-Wallet F4 | board | "Whish" and "OMT" are provider names (data). |
| `wallet.withdraw.note` | You'll confirm where it goes on the test page. Never enter a real account number. | X6 · M56 |  | S12-Wallet F4 | board |  |
| `wallet.withdraw.submit` | Withdraw {{amount}} | X6 · M56 | {{amount}} | S12-Wallet F4 | board |  |

### X7 comforts

| Key | English | Screen | Placeholders (data) | Source | From | Note |
|---|---|---|---|---|---|---|
| `find.campus.saved` | Saved rides | X7 · M22 |  | S6-WhereTo F0 ("Saved rides · X7"; the "X7" is a board tag) | board | S0-91. |
| `find.campus.saved.row.to` | To {{campus}}, by {{time}} | X7 · M22 | {{campus}} {{time}} | S6-WhereTo F0 | board |  |
| `find.campus.saved.row.from` | From {{area}} · {{days}} | X7 · M22 | {{area}} {{days}} | S6-WhereTo F0 ("From Gemmayzeh · Mondays") | board |  |
| `find.results.alertMe` | Alert me about new matches | X7 · M23 |  | S6-Results F3 | board |  |
| `publish.seats.instantBooking.label` | Instant booking | X7 · M19 |  | S7-Seats F0 | board |  |
| `publish.seats.instantBooking.hint` | Passengers book without waiting for you | X7 · M19 |  | S7-Seats F0 | board |  |
| `publish.review.instantBooking.off` | Instant booking off | X7 · M20 |  | S7-Seats F1 | board |  |
| `chat.group.title` | {{day}}'s ride · {{count}} people | X7 · M42 group | {{day}} {{count}} | S12-Comforts F0 ("Monday's ride · 3 people") | board |  |
| `pin.search.result.area` | Area, {{district}} | X7 · M17 place search | {{district}} | S12-Comforts F2 ("Area, Metn") | board |  |
| `settings.notificationTypes.title` | Notifications | X7 · M65 |  | S12-Comforts F4 | board |  |
| `settings.notificationTypes.requests` | Requests and invites | X7 · M65 |  | S12-Comforts F4 | board |  |
| `settings.notificationTypes.tripChanges` | Trip changes and cancellations | X7 · M65 |  | S12-Comforts F4 | board |  |
| `settings.notificationTypes.reminders` | Reminders before a trip | X7 · M65 |  | S12-Comforts F4 | board |  |
| `settings.notificationTypes.messages` | Messages | X7 · M65 |  | S12-Comforts F4 | board |  |
| `settings.notificationTypes.savedRides` | Saved rides | X7 · M65 |  | S12-Comforts F4 | board |  |
| `settings.notificationTypes.alwaysOn` | Safety and account notices always come through. | X7 · M65 |  | S12-Comforts F4 | board |  |

## 8. Console (`en.draft.console.json`)

From the five S13 boards (1200 × 760 browser frames). Keys under `console.*` (06 R-12). Names, campus rows, holiday names, staff-typed reasons, report quotes, figures and dates are data.

### shell

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.app.name` | CoUSJ Console | C00 |  | S13-Console F0 |  |
| `console.nav.overview` | Overview | C00 |  | S13-Console F0 |  |
| `console.nav.reports` | Reports | C00 |  | S13-Console F0 |  |
| `console.nav.contests` | Contests | C00 |  | S13-Console F0 |  |
| `console.nav.users` | Users | C00 |  | S13-Console F0 |  |
| `console.nav.campuses` | Campuses | C00 |  | S13-Console F0 |  |
| `console.nav.calendar` | Calendar | C00 |  | S13-Console F0 |  |
| `console.nav.rules` | Rules | C00 |  | S13-Console F0 |  |
| `console.nav.settings` | Settings | C00 |  | S13-Console F0 |  |
| `console.nav.auditLog` | Audit log | C00 |  | S13-Console F0 |  |
| `console.nav.pricing` | Pricing | C00 (X3) |  | S13-Ops F0 |  |
| `console.nav.vehicleReview` | Vehicle review | C00 (X3) |  | S13-Ops F0 |  |
| `console.nav.stats` | Stats | C00 (X3) |  | S13-Ops F0 |  |
| `console.nav.wallet` | Wallet | C00 (X6) |  | S13-Ops F0 |  |
| `console.role.admin` | Admin | C00, C06 |  | S13-Campuses F0 ("Admin · Sign out"), S13-Users F2 |  |
| `console.role.moderator` | Moderator | C00, C05, C06 |  | S13-Console F0 ("Moderator · Sign out"), S13-Users F0 |  |
| `console.shell.signOut` | Sign out | C00 |  | S13-Console F0 |  |

### sign-in

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.signIn.code.title` | Enter your code | C01 |  | S13-Console F1 |  |
| `console.signIn.code.hint` | From your authenticator app, after signing in with your USJ account. | C01 |  | S13-Console F1 |  |
| `console.signIn.code.continue` | Continue | C01 |  | S13-Console F1 |  |

### overview

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.overview.title` | Overview | C02 |  | S13-Console F0 |  |
| `console.filter.allCampuses` | All campuses | C02, C08 |  | S13-Console F0, S13-Campuses F2 |  |
| `console.overview.needsYou` | Needs you | C02 |  | S13-Console F0 |  |
| `console.overview.reportsOverdue_one` | {{count}} report overdue | C02 | {{count}} | S13-Console F0 |  |
| `console.overview.reportsOverdue_other` | {{count}} reports overdue | C02 | {{count}} | S13-Console F0 | derived. |
| `console.overview.reportLine` | {{category}} · filed {{age}} ago · unassigned | C02 | {{category}} {{age}} | S13-Console F0 |  |
| `console.overview.open` | Open → | C02 |  | S13-Console F0 |  |
| `console.overview.moreReports_one` | {{count}} more report waiting | C02 | {{count}} | S13-Console F0 | derived. |
| `console.overview.moreReports_other` | {{count}} more reports waiting | C02 | {{count}} | S13-Console F0 |  |
| `console.overview.assigned` | {{count}} assigned to you · oldest {{age}} | C02 | {{count}} {{age}} | S13-Console F0 |  |
| `console.overview.contestsToDecide_one` | {{count}} contest to decide | C02 | {{count}} | S13-Console F0 |  |
| `console.overview.contestsToDecide_other` | {{count}} contests to decide | C02 | {{count}} | S13-Console F0 | derived. |
| `console.overview.contestLine` | {{kind}} · opened {{age}} ago | C02 | {{kind}} {{age}} | S13-Console F0 |  |
| `console.contest.kind.noShow` | A no-show mark | C02, C04 |  | S13-Console F0 |  |
| `console.overview.campusesThisWeek` | Campuses this week | C02 |  | S13-Console F0 |  |
| `console.column.campus` | Campus | C02, C07 |  | S13-Console F0, S13-Campuses F0 |  |
| `console.column.tripsNext7Days` | Trips, next 7 days | C02 |  | S13-Console F0 |  |
| `console.column.bookedSeats` | Booked seats | C02 |  | S13-Console F0 |  |
| `console.column.openPins` | Open pins | C02, C07 |  | S13-Console F0, S13-Campuses F0 |  |

### campuses, calendar, rules (C07-C10)

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.campuses.title` | Campuses | C07 |  | S13-Campuses F0 |  |
| `console.campuses.add` | Add campus | C07 |  | S13-Campuses F0 |  |
| `console.column.code` | Code | C07 |  | S13-Campuses F0 |  |
| `console.column.trips7Days` | Trips, 7 days | C07 |  | S13-Campuses F0 | The Overview says "Trips, next 7 days" for the same figure. |
| `console.column.outline` | Outline | C07 |  | S13-Campuses F0 |  |
| `console.column.status` | Status | C03, C07 |  | S13-Campuses F0, S13-Reports F0 |  |
| `console.campus.outline.outline` | Outline | C07 |  | S13-Campuses F0 |  |
| `console.campus.outline.circle` | Circle | C07 |  | S13-Campuses F0 |  |
| `console.campus.status.open` | Open | C07 |  | S13-Campuses F0 |  |
| `console.campus.tab.details` | Details | C07 |  | S13-Campuses F1 |  |
| `console.campus.tab.gates` | Gates and pickup points | C07 |  | S13-Campuses F1 |  |
| `console.campus.field.name` | Name | C07 |  | S13-Campuses F1 |  |
| `console.campus.field.shortName` | Short name | C07 |  | S13-Campuses F1 |  |
| `console.campus.field.address` | Address | C07 |  | S13-Campuses F1 |  |
| `console.campus.field.latitude` | Latitude | C07 |  | S13-Campuses F1 |  |
| `console.campus.field.longitude` | Longitude | C07 |  | S13-Campuses F1 |  |
| `console.campus.outline.none` | None · {{radius}} m circle | C07 | {{radius}} | S13-Campuses F1 |  |
| `console.campus.viewOnOsm` | View on OpenStreetMap ↗ | C07 |  | S13-Campuses F1 |  |
| `console.campus.mapPreview.a11y` | Map preview around the campus point | C07 |  | S13-Campuses F1 |  |
| `console.common.save` | Save | C07 |  | S13-Campuses F1 |  |
| `console.calendar.add` | Add date | C08 |  | S13-Campuses F2 |  |
| `console.column.date` | Date | C08 |  | S13-Campuses F2 |  |
| `console.column.kind` | Kind | C08 |  | S13-Campuses F2 |  |
| `console.calendar.kind.public` | Public | C08 |  | S13-Campuses F2 |  |
| `console.calendar.kind.usj` | USJ | C08 |  | S13-Campuses F2 |  |
| `console.calendar.kind.closure` | Closure | C08 |  | S13-Campuses F2 |  |
| `console.calendar.campusClosed` | Campus closed | C08 |  | S13-Campuses F2 |  |
| `console.calendar.status.confirmed` | Confirmed | C08 |  | S13-Campuses F2 |  |
| `console.calendar.status.toConfirm` | To confirm | C08 |  | S13-Campuses F2 |  |
| `console.rules.group.requests` | Requests and cancellations | C09 |  | S13-Campuses F3 |  |
| `console.rules.requestsClose` | Requests close before departure | C09 |  | S13-Campuses F3 |  |
| `console.rules.lateCancellationFrom` | Late cancellation from | C09 |  | S13-Campuses F3 |  |
| `console.rules.lateCancellationFrom.value` | {{hours}} h before | C09 | {{hours}} | S13-Campuses F3 |  |
| `console.rules.seatsMax` | Seats per trip, at most | C09 |  | S13-Campuses F3 |  |
| `console.rules.group.arrival` | Arrival | C09 |  | S13-Campuses F3 |  |
| `console.rules.lateArrivalAfter` | Late arrival after the promise | C09 |  | S13-Campuses F3 |  |
| `console.rules.campusCircle` | Campus circle when no outline | C09 |  | S13-Campuses F3 |  |
| `console.common.edit` | Edit | C09, C10 |  | S13-Campuses F3 |  |

### pricing and vehicle review (X3), audit log, wallet (X6)

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.pricing.title` | Pricing | C12 (X3) |  | S13-Ops F0 |  |
| `console.pricing.tab.fuel` | Fuel | C12 |  | S13-Ops F0 |  |
| `console.pricing.tab.electricity` | Electricity | C12 |  | S13-Ops F0 |  |
| `console.pricing.tab.exchangeRate` | Exchange rate | C12 |  | S13-Ops F0 |  |
| `console.pricing.tab.rules` | Cost-share rules | C12 |  | S13-Ops F0 |  |
| `console.pricing.current` | {{fuel}} · {{amount}} LBP per litre | C12 | {{fuel}} {{amount}} | S13-Ops F0 |  |
| `console.pricing.source` | Official weekly fuel price · updated automatically · {{date}} | C12 | {{date}} | S13-Ops F0 | The board says "Official weekly price"; "fuel price" is banned-words.json's own exception, so the recommended wording passes 07 §8.3 (fix round 1). |
| `console.pricing.upToDate` | Up to date | C12 |  | S13-Ops F0 |  |
| `console.pricing.column.weekOf` | Week of | C12 |  | S13-Ops F0 |  |
| `console.pricing.column.perLitre` | {{fuel}}, LBP/L | C12 | {{fuel}} | S13-Ops F0 ("95 octane, LBP/L") |  |
| `console.pricing.fuel.octane95` | 95 octane | C12 |  | S13-Ops F0 |  |
| `console.pricing.fuel.octane98` | 98 octane | C12 |  | S13-Ops F0 |  |
| `console.pricing.fuel.diesel` | Diesel | C12 |  | S13-Ops F0 |  |
| `console.vehicles.column.driver` | Driver | C13 (X3) |  | S13-Ops F1 |  |
| `console.vehicles.column.carAsTyped` | Car as typed | C13 |  | S13-Ops F1 |  |
| `console.vehicles.column.category` | Category chosen | C13 |  | S13-Ops F1 |  |
| `console.vehicles.category.smallSuv` | Small SUV | C13 |  | S13-Ops F1 |  |
| `console.vehicles.category.smallCar` | Small car | C13 |  | S13-Ops F1 |  |
| `console.vehicles.category.mediumCar` | Medium car | C13 |  | S13-Ops F1 |  |
| `console.vehicles.fuelUseUsed` | Fuel use used | C13 |  | S13-Ops F1 |  |
| `console.vehicles.approve` | Approve | C13 |  | S13-Ops F1 |  |
| `console.vehicles.lower` | Lower to a small car | C13 |  | S13-Ops F1 |  |
| `console.vehicles.reject` | Reject | C13 |  | S13-Ops F1 |  |
| `console.decide.reason` | Reason | C03, C05, C13 |  | S13-Ops F1, S13-Reports F1, S13-Users F1 |  |
| `console.vehicles.approveAs` | Approve {{category}} | C13 | {{category}} | S13-Ops F1 |  |
| `console.audit.filter.last7Days` | Last 7 days | C11 |  | S13-Ops F2 |  |
| `console.filter.anyone` | Anyone | C03, C11 |  | S13-Ops F2, S13-Reports F0 |  |
| `console.audit.filter.anyAction` | Any action | C11 |  | S13-Ops F2 |  |
| `console.audit.column.time` | Time | C11 |  | S13-Ops F2 |  |
| `console.audit.column.who` | Who | C11 |  | S13-Ops F2 |  |
| `console.audit.column.action` | Action | C11 |  | S13-Ops F2 |  |
| `console.column.about` | About | C03, C11 |  | S13-Ops F2, S13-Reports F0 |  |
| `console.audit.actor.system` | System | C11 |  | S13-Ops F2 |  |
| `console.audit.action.warning` | Warning | C11 |  | S13-Ops F2 |  |
| `console.audit.action.campusEdited` | Campus edited | C11 |  | S13-Ops F2 |  |
| `console.audit.action.fuelPriceApproved` | Fuel price approved | C11 |  | S13-Ops F2 | Allowed ("fuel price" is the exception); S0-139 made fuel prices automatic, so this action may no longer exist. |
| `console.audit.action.tripCancelled` | Trip cancelled | C11 |  | S13-Ops F2 |  |
| `console.audit.action.driverSuspended` | Driver suspended | C11 |  | S13-Ops F2 |  |
| `console.wallet.testMode` | TEST MODE | C15 (X6) |  | S13-Ops F3 |  |
| `console.wallet.paidRidesOn` | Paid rides are on | C15 |  | S13-Ops F3 |  |
| `console.wallet.since` | Since {{date}} · {{name}} | C15 | {{date}} {{name}} | S13-Ops F3 |  |
| `console.wallet.turnOff` | Turn off paid rides | C15 |  | S13-Ops F3 |  |
| `console.wallet.held` | Money held for rides | C15 |  | S13-Ops F3 |  |
| `console.wallet.held.value` | {{amount}} · $t(console.wallet.holds, {"count": {{count}}}) | C15 | {{amount}} {{count}} | S13-Ops F3 | v0 wrote "{{count}} holds", wrong for one hold; a count takes i18next plural forms (05 §13.1), nested as in the reliability line. Fix round 1. |
| `console.wallet.holds_one` | {{count}} hold | C15 | {{count}} | S13-Ops F3 | derived. Fix round 1. |
| `console.wallet.holds_other` | {{count}} holds | C15 | {{count}} | S13-Ops F3 | Fix round 1. |
| `console.wallet.disputes` | Disputes with money | C15 |  | S13-Ops F3 |  |
| `console.wallet.releasesBlocked` | Releases blocked | C15 |  | S13-Ops F3 |  |
| `console.wallet.checks` | Checks | C15 |  | S13-Ops F3 |  |
| `console.wallet.checks.passing` | All passing · {{time}} | C15 | {{time}} | S13-Ops F3 |  |

### reports (C03)

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.reports.title` | Reports | C03 |  | S13-Reports F0 |  |
| `console.reports.filter.openInReview` | Open and in review | C03 |  | S13-Reports F0 |  |
| `console.reports.filter.anyCategory` | Any category | C03 |  | S13-Reports F0 |  |
| `console.reports.column.age` | Age | C03 |  | S13-Reports F0 |  |
| `console.reports.column.category` | Category | C03 |  | S13-Reports F0 |  |
| `console.reports.column.source` | Source | C03 |  | S13-Reports F0 |  |
| `console.reports.column.filedBy` | Filed by | C03 |  | S13-Reports F0 |  |
| `console.reports.column.others` | Others | C03 |  | S13-Reports F0 |  |
| `console.reports.column.assignee` | Assignee | C03 |  | S13-Reports F0 |  |
| `console.reports.source.chat` | Chat | C03 |  | S13-Reports F0 |  |
| `console.reports.source.trip` | Trip | C03 |  | S13-Reports F0 |  |
| `console.reports.category.harassment` | Harassment | C03 |  | S13-Reports F0 | The member-facing category is "Harassment or threats" (M62). |
| `console.reports.category.unsafeDriving` | Unsafe driving | C03 |  | S13-Reports F0 |  |
| `console.reports.category.askedForCash` | Asked for cash or more money | C03 |  | S13-Reports F0 | The same words as the member-facing category (M62), decided Thu 24 Dec 2026 (B40). |
| `console.reports.status.overdue` | Overdue | C03 |  | S13-Reports F0 |  |
| `console.reports.status.inReview` | In review | C03 |  | S13-Reports F0 |  |
| `console.reports.status.open` | Open | C03 |  | S13-Reports F0 |  |
| `console.report.title` | {{category}} · about {{name}} | C03 | {{category}} {{name}} | S13-Reports F1 |  |
| `console.report.take` | Take | C03 |  | S13-Reports F1 |  |
| `console.report.filed` | Report · filed {{age}} ago from the {{source}} by {{name}} | C03 | {{age}} {{source}} {{name}} | S13-Reports F1 |  |
| `console.report.evidence` | Evidence · captured when filed | C03 |  | S13-Reports F1 |  |
| `console.report.message.reported` | {{name}} (reported) · {{time}} | C03 | {{name}} {{time}} | S13-Reports F1 |  |
| `console.report.message.other` | {{name}} · {{time}} | C03 | {{name}} {{time}} | S13-Reports F1 |  |
| `console.report.viewConversation` | View full conversation | C03 |  | S13-Reports F1 ("View full conversation · Remove a message") |  |
| `console.report.removeMessage` | Remove a message | C03 |  | S13-Reports F1 |  |
| `console.report.also` | Also | C03 |  | S13-Reports F1 |  |
| `console.report.alsoNone` | No other open report on {{name}} · no contest on this trip | C03 | {{name}} | S13-Reports F1 | The board draws "Karim"; the console names a member by the display name (06 UserChip, line 461), never the given name alone (07 §8.2). Fix round 1. |
| `console.decide.title` | Decide | C03, C05 |  | S13-Reports F1, S13-Users F1 |  |
| `console.decide.dismiss` | Dismiss | C03 |  | S13-Reports F1 |  |
| `console.decide.warn` | Warn | C03, C05 |  | S13-Reports F1, S13-Users F1 |  |
| `console.decide.suspend7` | Suspend 7 days | C03, C05 |  | S13-Reports F1 |  |
| `console.decide.suspend30` | Suspend 30 days | C03, C05 |  | S13-Reports F1 |  |
| `console.decide.escalate` | Escalate to an admin | C03 |  | S13-Reports F1 |  |
| `console.decide.warnPerson` | Warn {{name}} | C03 | {{name}} | S13-Reports F1 | The board draws "Warn Karim"; the display name (06 UserChip; fix round 1). |
| `console.decide.suspendPerson` | Suspend {{name}} for {{days}} days | C05 | {{name}} {{days}} | S13-Users F1 | The board draws "Karim"; the display name (06 UserChip; fix round 1). |

### users and staff (C05, C06)

| Key | English | Screen | Placeholders (data) | Source | Note |
|---|---|---|---|---|---|
| `console.users.title` | Users | C05 |  | S13-Users F0 |  |
| `console.users.searchBy.name` | Name | C05 |  | S13-Users F0 | The other search mode, "E-mail" (06 §9.5), is not visible. |
| `console.users.status.active` | Active | C05 |  | S13-Users F0 |  |
| `console.users.status.suspended` | Suspended | C05 |  | S13-Users F0 |  |
| `console.users.status.suspendedUntil` | Suspended until {{date}} | C05 | {{date}} | 06 §9.5 Identity (line 638) | Account status as 06 §9.5 lists it ("suspended until …"); the users list keeps the drawn "Suspended". Not drawn. Fix round 2. |
| `console.users.status.banned` | Banned | C05 |  | 06 §9.5 Identity (line 638) | Not drawn. Fix round 2. |
| `console.users.status.deleting` | Deleting | C05 |  | 06 §9.5 Identity (line 638) | Deletion scheduled, not yet done (06 §9.5). Not drawn. Fix round 2. |
| `console.users.status.deleted` | Deleted | C05 |  | 06 §9.5 Identity (line 638) | Not drawn. Fix round 2. |
| `console.member.faculty` | Faculty | C05 |  | S13-Users F1 |  |
| `console.member.faculty.none` | Not given | C05 |  | 06 §9.5 (line 638) | The faculty row when the member added none (06 §9.5 Identity, S0-20). Not drawn. Fix round 1. |
| `console.member.deleted` | Deleted member | C03, C04, C05 (UserChip) |  | 06 §8.2 UserChip (line 461) | A pseudonymised account in any UserChip. Not drawn. Fix round 1. |
| `console.member.campus` | Campus | C05 |  | S13-Users F1 |  |
| `console.member.since` | Member since | C05 |  | S13-Users F1 |  |
| `console.member.status` | Account status | C05 |  | 06 §9.5 Identity (line 638) | The Identity block's field; its values are console.users.status.*. Not drawn as a label. Fix round 2. |
| `console.member.lastSignIn` | Last sign-in | C05 |  | 06 §9.5 Identity (line 638) | The date only (06 §9.5). Not drawn. Fix round 2. |
| `console.member.email` | E-mail | C05 |  | 06 §9.5 Identity (line 638) | Admins only (06 §9.5). Not drawn. Fix round 2. |
| `console.member.verified` | Verified | C05 |  | S13-Users F1 |  |
| `console.member.verifiedSince` | Since {{date}} | C05 | {{date}} | S13-Users F1 | Only the console shows the date (05 P1). 06 §9.5 writes "Verified since <date>"; the board splits it into the label and this value. |
| `console.member.verified.none` | No completed trip yet | C05 |  | 06 §9.5 (line 639) | The Verified row of a member without the mark (06 §9.5: "Not shown: No completed trip yet", the only way to be without it). Not drawn. Fix round 1. |
| `console.member.attestations` | Attestations | C05 |  | S13-Users F1 |  |
| `console.member.attestations.value` | 18+ · Charter v{{version}} · Drives | C05 | {{version}} | S13-Users F1 |  |
| `console.member.reports` | Reports | C05 |  | S13-Users F1 |  |
| `console.member.reports.value` | {{received}} received · {{filed}} filed | C05 | {{received}} {{filed}} | S13-Users F1 |  |
| `console.member.sanctions` | Sanctions | C05 |  | S13-Users F1 |  |
| `console.member.sanctions.none` | None | C05 |  | S13-Users F1 |  |
| `console.member.reliability` | Reliability | C05 |  | S13-Users F1 |  |
| `console.member.reliability.value` | $t(console.reliability.lateCancellations, {"count": {{lateCancellations}}}) · $t(console.reliability.noShows, {"count": {{noShows}}}) · $t(console.reliability.lateArrivals, {"count": {{lateArrivals}}}) | C05 | {{lateCancellations}} {{noShows}} {{lateArrivals}} | S13-Users F1 ("0 late cancellations · 0 no-shows · 1 late arrival") | Three counts: i18next nesting, as in the app's X4 line. |
| `console.reliability.lateCancellations_one` | {{count}} late cancellation | C05 | {{count}} | S13-Users F1 | derived. |
| `console.reliability.lateCancellations_other` | {{count}} late cancellations | C05 | {{count}} | S13-Users F1 |  |
| `console.reliability.noShows_one` | {{count}} no-show | C05 | {{count}} | S13-Users F1 | derived. |
| `console.reliability.noShows_other` | {{count}} no-shows | C05 | {{count}} | S13-Users F1 |  |
| `console.reliability.lateArrivals_one` | {{count}} late arrival | C05 | {{count}} | S13-Users F1 |  |
| `console.reliability.lateArrivals_other` | {{count}} late arrivals | C05 | {{count}} | S13-Users F1 | derived. |
| `console.member.car` | Car | C05 |  | S13-Users F1 |  |
| `console.staff.title` | Staff | C06 |  | S13-Users F2 |  |
| `console.staff.add` | Add staff | C06 |  | S13-Users F2 |  |
| `console.staff.column.name` | Name | C06 |  | S13-Users F2 |  |
| `console.staff.column.role` | Role | C06 |  | S13-Users F2 |  |
| `console.staff.column.grantedBy` | Granted by | C06 |  | S13-Users F2 |  |
| `console.staff.column.lastSignIn` | Last sign-in | C06 |  | S13-Users F2 |  |
| `console.staff.column.code` | Code | C06 |  | S13-Users F2 |  |

## 9. How this was produced (reproducible)

All in this folder's `tools/`; nothing under `C:/dev/cousj` or `ui-design` was written.

1. `prep.mjs` copies each `S<n>-*.src.html` into `work/pages/`, turning every `<i-con>` into an empty marker that keeps the icon's name and label. It does **not** run `tools/canvas-build/build.mjs`: that script always rewrites `design/canvas/project/*.dc.html`, even with `--preview`, and `ui-design` is read only for this task. (The existing previews were not used either: eight were older than their sources, among them S1-People, S4-SignIn, S5-Card, S5-NextRide, S7-Seats and S9-Day.)
2. `extract.mjs` opens each page in headless Chrome (map-lab's `puppeteer-core`, imported read-only, with the system Chrome) and finds the artboards by their frame (360 × 800 Android, 393 × 852 iPhone, the partial shell frames, and the console's 1200 × 760 windows). It keeps each frame's visible lines, `aria-label`s and `alt`s, and, outside the frames, only text set in the phones' faces (Roboto, SF Pro), which is how the S1-S3 component specimens are drawn; the boards' own notes are in Inter and are skipped. Output: `work/raw/*.json`, `work/condensed.txt`.
3. `lines.mjs` lists every distinct line and accessible name per board range (`work/core-lines.tsv`: 648 for S1-S11).
4. `core.mjs`, `extras.mjs`, `console.mjs`, `legal.mjs` hold the keys (written by hand from the lines above, the boards' notes and 05/07/08); `classify.mjs` says what every other line is.
5. `build.mjs` writes the three JSON files, runs the repository's catalogue rules over them (copied into `i18n-rules.mjs`), runs `ns-check.mjs` (05 §5's namespaces: 0 problems), and checks that every Core line is classified (0 left). `notes.mjs` writes this file.
6. **Fix round 1** (Wed 21 Oct 2026): `rename-r1.mjs` renamed the keys into 05 §5's namespaces in one pass (a quoted key and a nested `$t()` key at once); the value changes, new keys and notes were edited by hand in the catalogue files; `fixes-r1.md` lists every change with its source. v0's files are kept unchanged in `v0/`. To rebuild: `node tools/build.mjs && node tools/notes.mjs`.
