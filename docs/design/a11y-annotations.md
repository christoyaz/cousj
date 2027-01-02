# Accessibility annotations for the Core screens (proposed, D12)

Draft for the student, Sun 18 Oct 2026, from the locked boards S1…S13. **Proposed, not decided:** nothing here is a student decision yet. It is the annotation set 07 D12 asks for ("annotated frames: focus order, accessible names for icon-only buttons, headers, live regions") and that UD-READY item 9 needs; `checklist.md` (same folder) shows that no such annotation exists on the canvas today (its G6).

**Revision r1, Wed 21 Oct 2026.** Fixed after the independent check (`fixes-r1.md` lists each change): the stop label follows its one key (P11), composed names are whole sentences per variant (§0, P10, M12), the handle's names are decided by S0-93 (P7), P6's rule now cites its line, the strings decided by later S0 entries are used as decided (M32, M39, M62), M27's expiry line is gone, M28's example uses a persona, M35's faculty is always shown. `checklist.md` §7.3 says when this document can count as item 9's "annotations". Line references such as 05:1643 are line numbers in the repo's design files at commit 697c600 (see r2).

**Revision r2 (final), Wed 21 Oct 2026.** Fixed after the second check (`fixes-r2.md` lists each change): stop rows read the short name with no "Verified", in the row's visual order with the stop kind and the status (P11; M26, M36); M36's next-stop row is a person row, as S0-113 draws it; the given-name strings take the full name, because APP-CONCEPT ranks above the S0 entries that quoted them (M32, M39, M40, M62); every open point is decided (§4: the back button's name, a visible Close, the pin's move actions, Home's zoom buttons, the bell, Get help, the [P] names). Every line reference now points at commit 697c600, the repo's HEAD when r2 was finished (r1's fitted 34b17cd; the round started at 169ef30 and the branch was then rebased, but `git diff 169ef30 697c600 -- docs/design docs/concept` changes only 07 lines 1073, 1078–1079 and 1081 in place, none of them cited, so every cited line number is the same at both).

## 0. How to read this

- **Roles** are React Native `accessibilityRole` values: `header`, `button`, `link`, `checkbox`, `radio` (inside a `radiogroup`), `switch`, `adjustable`, `search`, `tab` (inside a `tablist`), `text`, `image`, `none`. **States**: `selected`, `checked`, `disabled`, `busy`, `expanded`.
- **Names** are the English strings; each becomes an i18n key (07 §8.5: "every accessible name is a key too"). The visible label starts the name (§9.1 2.5.3).
- **One whole sentence per variant (r1).** 05 §13.2 forbids "concatenation of translated fragments; whole sentences with interpolation" (05:1642). So every composed name below is one key per variant, with only data interpolated (names, places, times, counts). A translated word that changes with the state ("Verified", "Confirmed", "On the way, live", "Every Monday") is part of that variant's own sentence (an i18next context or plural variant), never a second key joined on. Where an example shows two forms, each form is its own sentence. The key set is settled with the copy pass (D11).
- **Source tag** after each name: **[B]** the role or `aria-label` is already in the board's HTML; **[V]** the name is the visible text on the board; **[05 …] / [07 …]** the design docs give it; **[P]** proposed here, to be confirmed.
- **Focus order** is the swipe order for TalkBack and VoiceOver and the Tab order for a keyboard or Switch Access. It follows the visual order (§9.1 2.4.3).
- **Live regions**: polite by default, assertive only for errors (05 §4.6 `Banner`). Android: `accessibilityLiveRegion`; iOS: `announceForAccessibility`.
- **Hit slop** (07 §3.4 `size.touch.min` 48 dp): listed where the drawn control is smaller than 48 dp. "Asymmetric" means the extra area goes on one side only, because the other side touches another control.

## 1. Shared patterns (every screen that shows the element uses the pattern; the per-screen tables only name it)

| Id | Element | Annotation | Source |
|---|---|---|---|
| P1 | `EnvRibbon` (non-production builds) | `text` "Staging build, fictitious data" (07 §5.9's accessible name, 07:875); **first** in the focus order of every screen (07 §9.2, 07:1219). Not drawn on any locked board yet (checklist G5) | [07 §5.9, §9.2; 05 §4.7] |
| P2 | Tab bar | `tablist`; five `tab`s "Home", "Trips", "Requests", "Chats", "Profile", `selected` on the current one; a count is part of the name: "Requests, 2 to answer" (05 §3.3), "Trips, 1 needs a decision", "Chats, 1 unread" ("9+" read "more than 9"); the badge itself is hidden. **Last** in the focus order. iPhone tab items are inside the glass capsule: each ≥ 48 wide and tall | [05 §3.3; P for Trips and Chats wording] |
| P3 | App bar | Back first: `button` "Back" [B] (decided r2-9: "Back" on every screen, as 07 §5.12 and the boards have it; 05 §3.3's destination title is amended; checklist D-19). Then the title: `header`. Then the trailing buttons. On the iPhone the glass buttons are 44 pt: hit slop 2 pt each side | [B; 05 §14 1.3.1] |
| P4 | The bell (Home and Trips, 05 §3.3; decided r2-14, checklist X19. Amended Sat 2 Jan 2027, issue 1418: Requests, Chats and Profile too) | `button` "Notifications" [B], with the unread count when there is one: "Notifications, 3 unread" [B]; hint "Opens your notifications" [P] | [B] |
| P5 | Large-title tab screens (M12–M15) | the large title is the screen's `header` (level 1); section titles ("Upcoming", "Past", "To answer", "Sent", "History", "Active", "Your rides", "Privacy and safety", "App") are `header` level 2 [B marks the section titles only] | [05 §14 1.3.1] |
| P6 | Map screens (M17, M23, M26, M28, M36, and M11's map) | the map: `accessible={false}` and its children hidden; the list in the sheet is the equivalent (07 §9.2). Order: P1 → Back → Emergency (M36 only) → MapControls "Zoom in", "Zoom out", "Show the whole route", "My location" [B] → the attribution as `text` "OpenFreeMap © OpenMapTiles, data from OpenStreetMap" with a `link` "OpenStreetMap" [P] → the sheet → the ActionBar button. With a screen reader on, the sheet opens at **full** (05 §4.9, 05:549: "With a screen reader on, the sheet opens at **full** and the map stays hidden from the reader", marked [I] there, so an inference to confirm in the build) | [07 §9.2, 05 §4.9, B] |
| P7 | Sheet handle (three-height sheet) | `button` "Show more" / "Show less" [B], **decided by S0-93**: the handle is the button, a 48 dp area around the grabber that steps peek → half → full and, at full, back to peek, "announced 'Show more' / 'Show less' with the new height" (index:1398; 07:890). So after each tap the new height is announced, as 07 §5.10 labels it ("Trip details, half height") [S0-93; 07 §5.10]; `expanded` false/true [P]; accessibility actions "Show more", "Show less" so the height changes without dragging. 05 §4.9's "Expand details" / "Collapse details" (05:546) are overridden (S0-93 note, 05:22). iPhone: the grabber is drawn 80 × 24, give it the 48 dp row | [B; S0-93; 07 §5.10] |
| P8 | ActionBar button (map screens) | `button`, the visible verb; **last** before the tab bar (there is none on map screens), so after the sheet content | [V] |
| P9 | Task sheet (M07, M24, M27, M31, M32, M35, M37, M38, M39, M40, M41, M62, M63, the price sheet, "How CoUSJ works") | modal: the page behind is hidden from the reader (`accessibilityViewIsModal` on iOS, `importantForAccessibility="no-hide-descendants"` behind it on Android); on open focus moves to the sheet title (`header`); on close focus returns to the control that opened it (05 §14 2.4.3); a visible **Close** `button` "Close" where the sheet has no dismissing button (checklist G8; WCAG 2.2 AA is a concept-level rule, APP-CONCEPT:100; decided r2-8, checklist D-14, X12); the scrim is not focusable | [05 §4.6, §14] |
| P10 | `TripCard` (M11, M23, M26/M36 peeks) | **two focus stops** (07 §5.5, 07:1217): the card, `button`, hint "Opens trip details"; the driver row, `button`, "Karim Haddad, Verified, 2 seats left", hint "Opens the person card" ("Verified" only when earned; nothing in its place otherwise). The card's name is **one whole sentence per ride status** (§0, 05:1642): before trip day "Pickup between 07:39 and 07:43, at CST Mar Roukoz, arrives by 07:55."; while live its own sentence "Pickup between 07:39 and 07:43, at CST Mar Roukoz, arrives by 07:55. On the way, live." (likewise "Ride hasn't started yet" and "Running late"), each its own key or context variant [P], never the first sentence with a status sentence joined on. The driver row has one sentence with "Verified" and one without, each with the seats plural. From a campus: "Leaves CST Mar Roukoz at 17:30." These sentences are adopted as written here (decision r2-16; 07 §5.5 had left them open since S0-64/S0-65); the copy pass (D11) may reword them | [07 §5.5, §9.2; 05 §13.2; S1-People] |
| P11 | `StopList` row | **Rewritten in r2 (decision r2-3).** One stop, one focus stop, `text` (or `button` when it opens something). It reads the short name exactly as the list writes it ("Maya K."), never the full name, and **never "Verified"**: the stop list shortens the name (APP-CONCEPT:44; 07 §5.4 "Names", 07:749; 05 P3, 05:401), carries no `VerifiedBadge` (07:749; OQ-ST-20, index:896) and is read "as written" (07 §9.2, 07:1215). The order is the row's visual order ("Order follows the visual order", 07:1197; "The visible label starts the accessible name", 07:1201): number, short name, stop kind, place, time, then the status chip on trip day. Before acceptance (no name, 05 P3): "Stop 2, near Jdeideh, about 07:44" (05:534); an approximate area (S0-95): "Stop 2, near Dekwaneh (approximate), about 07:44". After acceptance: "Stop 2, Maya K., pickup, near Jdeideh, about 07:44". On trip day, with the status chip of 07 §5.4 (Waiting · Picked up · Absent · Dropped, 07:747): "Stop 2, Maya K., pickup, near Jdeideh, about 07:44, waiting". The viewer's own stop ("You", 07:744): "Stop 1, you, pickup, Kaslik exit, about 07:37" [P]. Each is **one whole sentence** (§0; 05:1642): the key `trip.stop.a11y` "Stop {{index}}, {{label}}, about {{time}}" (05:1643, with 05:534's comma) and its context variants after acceptance, per stop kind and status [P]. `design-fixes.md` aligns 07:750's order ("Stop 2, about 07:41, pickup, Maya K., waiting") and 05:1643's colon with this one. The number badge and the marker are hidden. **Not a `StopList` row:** M36's next-stop row, which S0-113 draws as "the numbered passenger with the check" (index:1419), and M26's people rows (S0-110); both read like person rows, with the full name and "Verified" when earned (M26, M36 below) | [07 §5.4, §9.2; 05 §4.9, §13.2; APP-CONCEPT §2; S0-95, S0-110, S0-113; P for the variants] |
| P12 | Times | a range is read "between 07:39 and 07:43", a single estimate "about 07:41" (07 §9.2); "07:30 → 07:40" (a change) is read "was 07:30, now 07:40" [P] | [07 §9.2] |
| P13 | `StatusStrip` | offline (neutral): `text` "You're offline. Showing what was last loaded (updated 07:12).", announced once, polite (05 S-OFF, 05:387; S0-70); error over earlier data: the strip acts, so it is itself the `button`, "read with its action" (07:869): "Couldn't refresh. Showing your trips from 07:12. Try again" (S0-70's text), announced assertive; info strips that act ("Departure moved: 07:15 → 07:25. Keep your seat or cancel for free. Review"): `button`, polite when they appear | [05 §4.1; 07 §5.9; S0-70] |
| P14 | Snackbar | polite announcement of its text ("Seat cancelled. Karim Haddad was notified."); 10 s while a screen reader is on (05 §4.6 `Toast`); with Undo, Undo is a `button` reachable before it hides | [S3-Messages prose; 05 §4.6] |
| P15 | Loading | skeletons hidden; one polite announcement "Loading {screen title}" (05 S-LOAD; S3-States prose "Loading Trips" once); a busy button keeps its label and gets `busy` ("Publishing…") | [05 §4.1, §4.6] |
| P16 | `EmptyState` | icon tile hidden; the line is `text`; its button(s) follow | [05 §4.1] |
| P17 | Avatars, the Verified check, decorative icons | hidden (the board already sets `aria-hidden` on avatars and row icons); the check is read as "Verified" inside the row's name, never its own stop (07 §9.2) | [B; 07 §9.2] |
| P18 | Text fields | name = the visible label (never the placeholder alone); the error text is linked and announced; a counter is read "0 of 200" (05 §4.6) | [05 §4.6] |
| P19 | Disabled buttons with a reason | `disabled` plus the reason as the hint: "Continue, dimmed. Tick both boxes to continue." [P]; "Absent, available from 07:46" [P] | [P] |
| P20 | Rows that open a page | `button`, name = all visible text in reading order, hint "Opens …" [P]; the trailing chevron hidden | [05 §4.6 `ListRow`] |

## 2. Per screen

Each screen: headings (in order), focus order, the controls that need more than P-patterns, live regions, hit slop. Frames are named as in `checklist.md` §8 (the frame index; r1 moved it from §7).

### M01 · Boot gate and splash (S4-SignIn#6, #7; S4-Blocked#2)
- Headings: none (USJ logo + one sentence).
- Focus order: P1 → logo → status text → (can't reach) Try again → Get help (at the bottom).
- Logo: `image` "Université Saint-Joseph de Beyrouth" [B: the board's `role="img"` label]. "Starting…": `text`, polite once after the slow-start delay [P]. "We can't reach CoUSJ right now.": announced assertive when it appears [P].
- Try again: `button` [V]; Get help: `button` "Get help" at the bottom, as on M12's error (decided r2-10; the board's "Help" under Try again moves, checklist D-20, X20).

### M02 · Welcome and sign-in (S4-SignIn#0, #1, #4, #5, #8, #9)
- Headings: "Carpool with the USJ community" (`header`, the board's h1) [B].
- Focus order: P1 → USJ logo → headline → (refused/offline box) → Sign in → members line or state line → Privacy notice → Community charter → Help.
- Sign in: `button` "Sign in with your USJ account" [V], hint "Opens your browser" [S4-SignIn prose]; offline: `disabled`, hint "Sign-in needs an internet connection." [V].
- Refused box: `text` "This account can't use CoUSJ.", announced assertive on return from the browser [P]; the icon hidden.
- Cancelled line "Sign-in was cancelled. You can try again.": polite [P]. Offline strip "You're offline.": polite once (P13).
- Links: `link` ×3 [B]; Help is 27 × 48: hit slop 11 dp each side (15 dp to its neighbour).

### M03 · Auth callback (S4-SignIn#2, #3)
- Focus order: logo → "Signing you in…" (`text`, the spinner hidden; announced polite once) [P].

### M06 · Before you start, and About you (S4-FirstRun#0–#3)
- Headings: "Before you start" / "About you" (`header`, h1 in the board) [B]; inside the terms box: "Terms and conditions", "Community charter", "Privacy notice" as `header` level 2 [P].
- Focus order: title → the line under it → the terms box (a scrollable region the reader can enter, S4-FirstRun prose) → "I accept the terms and conditions" → "I'm 18 or older" → Continue → Sign out. About you: title → Faculty → Campus → Continue.
- Tick boxes: `checkbox` with `checked` [B]. Continue: P19 "Tick both boxes to continue." [P]. Dropdowns: `button` "Faculty, ESIB · Faculty of Engineering" / "Campus, choose your campus", hint "Opens the list" [P].
- Hit slop: the two rows are 36 dp and touch; on Android the first row has only 8 dp above it before the terms box, so it reaches 44 dp at most (checklist M06 DR-6). Fix in the design (a 12 dp gap, checklist X15): 44 dp does not meet 07 §3.4's 48 dp minimum or §9.1 2.5.8.

### M07 · Notifications pre-prompt (sheet; S6-Detail#5, S7-Published#1)
- P9. Headings: the sheet title ("Get told when Karim Haddad answers" / "Get told when someone asks for a seat").
- Focus order: title → the line → Turn on notifications → Not now.

### M08 · Before you drive (S4-Driver#0, #1)
- Headings: "Before you drive" (h1 in the board) [B].
- Focus order: P3 Back → title → line → licence `checkbox` → insurance `checkbox` → the two facts (`text`; icons hidden) → Confirm (P19 "Tick both boxes to offer rides." [P]).
- Hit slop: asymmetric (row 1 upwards into the subtitle text, row 2 downwards).

### M09 · Account suspended or closed (S4-Blocked#3, #4)
- Headings: "Account suspended" / "Account closed" (h1 in the board) [B].
- Focus order: title → date and reason (`text`) → trips line → Download my data → Delete my account → Help & contact → Sign out. Rows: P20.

### M10 · Update required / maintenance (S4-Blocked#0, #1)
- Focus order: logo → sentence → Update / Try again → Emergency (`button` "Emergency", hint "Opens emergency numbers") [V; P hint]. Icon mismatch: checklist D-7.

### M11 · Home (S5-Card, S5-NextRide, S5-Attention, S5-States, S3-Shell#2)
- Headings: Home has no visible title: give the screen a hidden `header` "Home" as the first stop after P1 [P]. "How CoUSJ works" is the sheet's `header`; its three steps are a list, each step's title a `header` level 2 [P].
- Focus order: P1 → hidden "Home" → bell (P4) → Zoom in → Zoom out (decided r2-12; not drawn yet, checklist X11) → the card from the top: attention strip (P13 as `button`) → next ride (P10, then "Open trip day") → "Where to?" → "Offer a ride" → P2 tab bar. The map is P6 (hidden; its campuses are listed on M22). The attribution stays reachable after the card [P].
- Controls: "Where to?" `button`, hint "Choose a campus" [P]; "Offer a ride" `button` [V]; the driver's next drive: `button` "Tuesday 13 October, driving to CST Mar Roukoz. Leaves 07:25, arrives by 07:55." and its row `button` "2 passengers, 1 seat left" [P]; "Open trip day" `button` [V]; attention "2 requests to answer" `button`, hint "Opens Requests" [P].
- Live regions: offline strip once (P13); "Ride hasn't started yet" → "On the way · live" changes are polite; ETA changes only when they move by ≥ 2 min (§9.1 4.1.3). Loading: "Loading your next ride" once (P15) [P]. "Map unavailable": `text`, not announced (the card keeps working) [P].
- "How CoUSJ works": P9 with no Close by design (only "Got it" closes it, S0-88); focus starts on its title and stays inside until Got it.
- Hit slop: the iPhone bell 44 pt (2 pt each side).
- Zoom buttons on the Home map: `button` "Zoom in", "Zoom out" above the attribution (decided r2-12, checklist G15, X11); the map itself stays hidden from the reader (P6). *Removed Thu 31 Dec 2026 (issue 1418 H1: the bell covered them; "Where to?" lists the same campuses), from this line and from the focus order above.*

### M12 · My trips (S8-Trips, S3-Lists, S3-Shell#0/#1, S3-States)
- Headings: "Trips" (level 1, not marked today) → "Upcoming", "Past" (level 2, marked [B]) → day headers "Mon 12 Oct" (level 3) [P].
- Focus order: P1 → bell → title → filter chips → (strip) → rows by day → P2.
- Filter chips All · Driving · Riding: `radiogroup` "Show", each `radio` with `selected` [P] (single choice); 32 dp tall: hit slop 8 dp above and below.
- `TripRow`: one `button` per trip, hint "Opens the trip"; its name is the visible text in order [P from 05 §4.6 `Card`], written as **one whole sentence per variant** (§0; 05:1642), for example riding, weekly, confirmed, driver verified: "Monday 12 October. To CST Mar Roukoz. Pickup between 07:39 and 07:43, with Karim Haddad, Verified. Every Monday. Confirmed." The state word, "Verified" and "Every Monday" belong to that variant's sentence (riding or driving × state × weekly or not × verified or not, as context variants), never to separate keys joined together [P]. The role icon and the state icon are hidden (the word carries it).
- Empty: P16 ("No trips in the next 7 days.", Find a ride as the one primary, then Offer a ride outlined; decided r2-15, checklist X21). Error, nothing loaded: P16 with "Try again" and "Get help" [B]. Error over earlier data: P13 assertive. Offline: P13. Loading: "Loading Trips" (P15) [S3-States prose].

### M13 · Requests and invites (S8-Requests)
- Headings: "Requests" (1) → "To answer", "Sent", "History" (2, marked [B]).
- Focus order: P1 → title → To answer cards → Sent cards (each card, then its own button) → History → P2.
- X4 (B76, off): on a pending request's card and its detail, the other member's reliability counts are read with the card, when there are any.
- Request card: `button` "Maya Khoury, Verified, asks for a seat. Monday 12 October, to CST. Adds 3 minutes, at CST 07:55." hint "Opens the request" [P]; the late line is part of the name: "3 minutes after your 07:55" [V]. Sent card: `text` or `button` with the status word ("Waiting for invites", "Pending"); "Remove my request" / "Withdraw" `button`s of their own [V].
- Copy fix before keys: thin spaces in "07:44 – 07:48" (checklist M13).

### M14 · Chats (S10-Chats)
- Headings: "Chats" (1) → "Active", "Past" (2, marked [B]).
- Row: `button` "Karim Haddad, Verified. 1 unread. I'll be at the bus stop at 07:40. 07:12" [P]; read-only rows start "Read-only." [V]. Empty: P16 with Find a ride.

### M15 · Profile (S11-Profile#0, #1)
- Headings: "Profile" (1) → "Your rides", "Privacy and safety", "App" (2) [P].
- Focus order: P1 → title → Notifications (the bell) → photo (hidden) → "Maya Khoury, Verified" (`text`) → faculty (`text`) → Edit profile → rows (P20: My cars, Ratings & reliability, Wallet, Privacy centre, Blocked members, My reports, Settings, Help & contact, Community charter) → Sign out → P2. *(Amended Sat 2 Jan 2027: on Android the bell, on its own row above the title, comes before the title, as on M12.)*
- Edit profile: 40 dp tall, hit slop 4 dp above and below.

### M44 · Edit profile (S11-Profile#2, #3)
- Headings: "Edit profile" (1) → "From your USJ account", "Your rides · only you see these" (2) [P].
- Focus order: Back → title → "Change photo" (`button`, the camera badge hidden) → Full name (`text`, "locked to your USJ account" as hint; the lock icon hidden) → USJ e-mail (same) → Faculty (`button` "Faculty, ESIB · Faculty of Engineering", hint "Opens the list") → Campus → Home → Car → Save.
- Hit slop: "Change photo" 20 dp tall → 14 dp above and below.

### M16 · Offer a ride, step 1 (S7-Route#0/#1, S7-Time#0–#3)
- Headings: "Offer a ride" (1); "Step 1 of 3" read with the title: "Offer a ride, step 1 of 3" [P].
- Focus order: Back → title/step → route card: from row → to row → swap → day chips → Leave at → At {campus} by → the drive-time line → Every week → Next.
- Route card rows: `button`s [B] "From Zouk Mosbeh, main road. Change the point" / "To CST Mar Roukoz. Change the campus" / empty: "Where are you heading? Choose the point" [B]. Swap: `button` "Swap the direction: to CST Mar Roukoz" [B]; after a swap announce the new order, polite: "From CST Mar Roukoz to Zouk Mosbeh, main road" [S3-Forms prose; wording P].
- Day chips: `radiogroup` "Day", `radio`s "Today", "Tomorrow", "Monday 12 October" with `selected` [P]; the row scrolls sideways today (checklist G9); decided r2-13: the chips wrap onto a second line, so every chip stays in the order (checklist X14).
- Time fields: `button` "Leave at, 07:30", hint "Opens the time picker" [P]; error: the field's name gets "error: With 22 min of driving: 07:52 or later" and the text is announced assertive [V; 05 §14 3.3.1].
- Every week: `switch` "Every week" with `checked` [B]; no line under it and no hint from it (S0-142b removed the line; checklist X7).
- Next: `button` "Next" [V] (DR-1: not a verb; recorded as an exception, decision r2-5); disabled with reason (P19).

### M17 · Pin picker (S6-Pin#0–#3; S7-Route#2)
- Headings: the label card's place "Near Gemmayzeh, Beirut" is the sheet's `header` [P]; "Common spots", "Recent" (2) [P].
- Focus order: P6 (Back → Zoom in → Zoom out → attribution) → the pin → handle (P7) → place label + drive time → Use my location → the privacy tip or "About this point" → common spots → recents → Confirm this point (*amended Thu 24 Dec 2026: "Use my location" is the first of the tools, 05 M17*).
- The map: hidden. The pin (decided r2-11): one focus stop, a `button` "Pickup point, near Gemmayzeh, Beirut" with four accessibility actions "Move north", "Move south", "Move east", "Move west" (one step each) [P]. The label card says where the point is ("Near Gemmayzeh, Beirut. 18 minutes to CST Mar Roukoz.") and is announced polite whenever the point moves [P].
- Privacy tip: `text` region with a `header` "About this point" and a "Got it" `button` (36 × 20 → hit slop) [V]; later the `button` "About this point" (P20).
- Rows: `button` "Use my location"; "Saint Nicolas stairs, Gemmayzeh"; "Gemmayzeh, near the stairs, used on Monday 5 October" [V].
- Keyboard and Switch Access: no nudge buttons are drawn (S0-92), so the pin's four move actions reach any point, besides Use my location, Common spots and Recent (decided r2-11, checklist D-12; the keyboard pass of 07 §9.3 checks it on the phone).
- Hit slop: iPhone handle and "About this point": asymmetric (handle upwards).

### M19 · Offer a ride, step 2 (S7-Seats#0, #2, #3)
- Focus order: Back → "Offer a ride, step 2 of 3" → Seats → car row → price row (X3) → Instant booking (X7) → Next.
- Seats: `adjustable` "Seats", value "3 seats", increment/decrement actions [B role; name P: "Seats, 3" in the board]; the − and + `button`s "One seat less" / "One seat more" [B] (40 dp: 4 dp hit slop); the value change announced polite ("3 seats") [05 §4.6].
- Car row: P20 "Toyota Yaris, grey, your default car" [V]. Price row (X3): P20 "$1.65 per seat, drops as more join" [V]; price sheet: P9 with header "Cost share per seat" (the board's "Price per seat" is a banned word; decided r2-17, checklist D-11, X6), the field "Share per seat (up to $1.65)" (P18), "Free" `button`, "How is this calculated?" `link` [B], Done (an exception to DR-1, decision r2-5).
- Instant booking (X7): `switch` with `checked` (missing in the board) [B role].

### M20 · Offer a ride, step 3: review (S7-Seats#1; S7-Published#2)
- Focus order: Back → "Offer a ride, step 3 of 3" → route preview (`image` hidden; the rows below carry it) → route row → day and times → seats → car → Publish.
- Publish: `busy` while publishing ("Publishing…", P15); errors announced assertive.

### M21 · Published (S7-Published#0, #1)
- Headings: "Your trip is published" (1) [P]; announced on arrival as the screen title.
- Focus order: check icon (hidden) → title → trip line → Find passengers now → Add the return trip → Done.

### M38 · Live-location consent (sheet; S7-Published#2, #3)
- P9. Headings: "Live location while you drive".
- Focus order: title → the text box (scrollable region, like M06's box) → Share my location → Not now.

### M22 · "Where to?" (S6-WhereTo, S3-Forms)
- Headings: "Where to?" (1) → "Recent", "Saved rides", "All campuses" (2) [P].
- Campus page focus order: Back → title → search → Recent → Saved rides → All campuses.
- Search: `search` "Search a campus" [B]; result count announced polite as you type ("3 campuses") [P].
- Campus rows: `radio` [B] "CSM Medical Sciences, Beirut, Achrafieh"; recent rows add "recent" [P]; the history and school icons hidden.
- Form: as M16 (route card rows "From Gemmayzeh, near the stairs. Change the pickup point" [B], swap [B], day chips, "Arrive at CST Mar Roukoz by, 07:55", Every week [B], Search).

### M23 · Search results (S6-Results)
- Headings: "3 drivers going to CST Mar Roukoz" (the sheet's `header`) [P].
- Focus order: P6 → handle → header → result cards (P10, two stops each) → empty-state line and "Alert me about new matches" (X7) → Post my request.
- Card with risk: the line "Might be tight for the driver's promise" is part of the card's name [V].
- Missing: MapControls (checklist G15).

### M24 · Post my request (sheet; S6-Post)
- P9 (needs Close). Headings: "Post my request".
- Focus order: title → trip summary (`text`: "From Jal el Dib, by the bus stop, to CST Mar Roukoz. Monday 12 October, arrive by 07:55.") → note field (P18, "0 of 200") → Post my request.

### M26 · Trip detail (S3-MapSheet, S6-Detail#0/#1/#4, S8-TripPage#0/#1, S3-Messages#4–#7, S3-States#1)
- Headings: the sheet's first line "Monday 12 October, to CST Mar Roukoz" is the screen's `header` (05 §14 2.4.6 asks a descriptive title) [P]; "Passengers", "Also in the car" (2) [P].
- Focus order: P6 (Back → MapControls → attribution) → handle → title → state strip (P13) → P10 (card, driver row) → ride status line → StopList (P11) → promise line → seats line → reliability → Report trip (`link`) → driver's rows Edit trip / Cancel trip, or the passenger's Cancel my seat → ActionBar button.
- Prospect stops (P11, S0-95): "Stop 2, near Dekwaneh (approximate), about 07:44". The driver's people rows (S8-TripPage#0, S0-110: "each rider's number, name, stop and time, → M35") are person rows, not P11: `button` "Maya Khoury, Verified. Stop 1, Jal el Dib, by the bus stop, about 07:41", hint "Opens the person card" [P]. Booked: "Your weekly seat, every Monday" [V]. The passenger's bar: "Message Karim Haddad" (the board's "Message Karim" takes the full name, checklist X4).
- Pending: strip "Request pending" polite; ActionBar "Withdraw request" [V].
- Live regions: state strips polite when they appear; the snackbar (P14); offline (P13).

### M27 · Request a seat (sheet; S6-Detail#2, #3)
- P9 (needs Close: S0-95 relies on swipe or back). Headings: "Request a seat".
- Focus order: title → "Karim Haddad, Monday 12 October, to CST Mar Roukoz" → your pickup ("Your pickup: Jal el Dib, by the bus stop. Between 07:39 and 07:43. Adds 4 minutes for the driver.") → note (P18) → Request a seat (`busy` while sending; "Request sent" announced polite, §9.1 4.1.3). No expiry line: S0-109 removed deadlines from requests (checklist D-5, X5).

### M28 · Find passengers (S7-Find)
- Headings: "2 passengers match" (sheet header) [P].
- Focus order: P6 → handle → header → trip line → passenger rows → Invite {name}.
- Rows: `radio` with `checked` [B] "Maya Khoury, Verified. Near Jal el Dib, by 07:55. Adds 3 minutes." [B text]; "Invited" read as the row's state [V]; the late line part of the name.
- ActionBar: "Invite {full name}", for example "Invite Jad Tannous" [V form; the board's "Elie Nassar" is not a demo-facing persona, checklist G16 and X1] (its name changes with the selection: announce polite). "Invite sent to Maya Khoury" snackbar (P14). Invite anyway: P9 with Cancel.
- Empty: P16 + "Back to my trip". Missing: MapControls (G15).

### M29 · Request / invite detail (S8-Accept)
- Headings: "Maya Khoury asks for a seat" / "Karim Haddad invites you" (sheet header) [P].
  *As built Thu 24 Dec 2026 (B102):* where the name opens the person card (M35) it is read as a `button`, not a
  header.
  *Proposed Sat 28 Nov 2026 (B33, as built):* a verified persona's header reads the Verified form, one
  sentence per variant (§0; 07 §9.2): "Maya Khoury, Verified, asks for a seat" (as the M13 card,
  :106) and "Karim Haddad, Verified, invites you"; the plain sentences stay for a member without the mark.
- Focus order: P6 → handle → header → day/campus → place → detour and arrival line → the note (`text`, quoted) → Decline → Accept.
- Late line: part of the reading order, "3 minutes after your promise, 07:55" [V]. Accept anyway: P9 with Cancel; "Accepted" announced polite after success.
- Map: the request pin and detour preview hidden (the place line is the equivalent).

### M30 · Edit trip (S8-Changes#0)
- Headings: "Edit trip" (1).
- Focus order: Back → title → scope `radiogroup` "Change" with "Only Mon 12 Oct" / "Every Monday" [B radios] → Start (P20) → Leave at → At CST by → Seats (`adjustable`, as M19) → the notice line ("2 passengers will be told and can cancel for free", `text`) → Save changes.

### M31 · Cancel (sheets; S3-Messages#0–#3, S8-Changes#1)
- P9. Headings: "Cancel your seat?" / "Cancel your trip?".
- Focus order: title → trip line → the warning strip (`text`; with X6 also the TEST MODE strip, read first, 07 §9.2) → scope radios (driver, weekly) [B] → Cancel my seat / Cancel trip (destructive) → Keep my seat / Keep my trip.

### M32 · Review the driver's changes (sheet; S8-Changes#2, #3)
- P9. Headings: the sheet title "Karim Haddad changed Monday's trip" (the board writes "Karim changed…"; S0-111 quoted that, but APP-CONCEPT:44 asks the full name in a ride context, decision r2-2, checklist D-4, X4).
- Focus order: title → each change as one `text`: "Departure: was 07:30, now 07:40" (P12) → "Pickup: was between 07:39 and 07:43, now between 07:49 and 07:53" → "At CST by: was 07:55, now 08:05" → Keep my seat → Cancel for free.

### M35 · Person card (sheet; S1-People, S8-TripPage#2)
- P9 (needs Close). Headings: "Karim Haddad" (sheet header).
- Focus order: name → "Verified. Has completed a trip on CoUSJ" (only when earned) → "Signed in with a USJ account" → faculty (always shown: S0-124b made faculty and campus required, and first run cannot finish without them, index:1432) → car → "Drives this trip every Monday" → (X4) ratings → Report → Block.

### M36 · Trip day (S9-Day, S9-Navigate, S9-NoShow)
- Headings: "Next stop · 07:41" (driver) / the ride status (passenger) as the sheet header [P].
- Focus order, driver: P6 (Back → Emergency → MapControls, missing today) → handle → the sheet header "Next stop, about 07:41" → the next-stop row, a person row and not P11 (S0-113: "the numbered passenger with the check", index:1419): "Stop 1, Maya Khoury, Verified, Jal el Dib, by the bus stop" [P] → I'm here → Absent → the other stops (P11, short names, no "Verified": "Stop 2, Rana N., pickup, Dekwaneh, by the pharmacy, about 07:47"; the board's "Rami Fares" is replaced by a persona written short, checklist X1, X4) → the campus line ("CST Mar Roukoz, about 07:53, promise 07:55") → Navigate.
- Focus order, passenger: Back → Emergency → handle → status line → P10 → quick replies → "Message Karim Haddad" (the board's "Message Karim" needs the full name: APP-CONCEPT:44, S0-34; S0-113 writes "Message {{driver}}"; checklist D-4, X4).
- Emergency: `button` "Emergency" [B], hint "Opens emergency numbers" [P]; fixed end slot.
- Absent before its time: P19 "Absent, available from 07:46" [P].
- Live regions: "On the way · live", "Running late · at CST about 08:01", "Sharing ended (time limit)" polite; ETA only on moves ≥ 2 min (§9.1 4.1.3); the live car hidden.
- Quick replies: a list of `button`s with a "More replies" `button` that opens the full set (07 §5.8; not drawn, checklist G9).

### M37 · Navigate chooser (sheet; S9-Navigate)
- P9 (needs Close). Headings: "Navigate with".
- Rows: `button` "Google Maps. Both stops, then CST. Opens the app." [V + P hint]; "Waze. Next stop only."; "Other app. Next stop only." The note lines are `text`.

### M39 · Absent / Driver didn't come (sheets; S9-NoShow)
- P9. Headings: "Mark Maya Khoury as absent?" / "Report that Karim Haddad didn't come?"; the lines "Maya Khoury can contest within 24 h." / "Karim Haddad can contest within 24 h." (the board and S0-115 write the given name; APP-CONCEPT:44 asks the full name, decision r2-2, checklist D-4, X4).
- Focus order: title → line → Mark absent / Report (destructive) → Cancel. The result is announced polite ("Marked absent") [P].

### M40 · Arrival and wrap-up (sheet; S9-Arrival#0, #1)
- P9 (needs Close). Headings: "Arrived at CST 08:01".
- Focus order: title → punctuality line ("6 minutes after your promise: a late-arrival mark" / "On time") → amount line (X6: "Your $1.65 (test) goes to Karim Haddad at 09:12", full name per r2-2; the TEST MODE strip first when amounts show, checklist D-17) → Contest the mark / Something's wrong? (`link`) → "Rate Karim Haddad" (X4; the board's "Rate Karim" takes the full name, r2-2).

### M41 · Contest (sheet; S9-Arrival#2, #3)
- P9 (needs Close). Headings: "Why were you late?".
- Focus order: title → `radiogroup` "Reason" with four `radio`s [B] → details field (P18, "0 of 500") → the line "A moderator decides. Nothing changes until then." → Send.
- Targets: the radios are 44 dp rows with no gap: make them 48 (checklist M41).

### M42 · Chat thread (S10-Conversation)
- Headings: the header "Karim Haddad, Verified, Monday 12 October, to CST 07:30" is a `button` that opens the person card [B text] and the screen's `header` [P].
- Focus order: Back → header → More (`button` "More", opens Report / Block) [B] → messages oldest to newest → quick replies → composer → Send [B].
- Messages: one element each (07 §5.8): "Karim Haddad, 18:31: Perfect, see you tomorrow!"; mine: "You, 18:20, read: Hi Karim, I'll be at the bus stop in Jal el Dib." [P]; day separators "Yesterday", "Today" as `header` level 2 [P].
- New incoming messages: polite announcement while the thread is open [P]. Read-only: the banner `text` first after the header (not drawn).
- Quick replies: as M36; the chips are 32 dp with 10 dp to the composer: hit slop 8 dp above and below.
- Hit slop: More and Send 44 → 2 dp each side.

### M43 · Notifications inbox (S10-Inbox)
- Headings: "Notifications" (1) → "Today", "Earlier" (2) [P].
- Rows: `button`, name = title + line + time, "unread" first when new: "Unread. Maya Khoury asks for a seat. Monday 12 October, to CST. 07:05." [P]; the dot hidden. Empty: P16.

### M58 · Privacy centre (S11-Privacy#0, #1)
- Headings: "Privacy centre" (1) → "Your choices" (2).
- Rows: P20; "Delete my account" keeps its red but is read like the others [V].

### M59 · Consents (S11-Privacy#4)
- Rows: `button` "Community charter. Accepted version 1.0, 12 October 2026" … "Live location sharing. Needed to offer rides, given 12 October" [V]; "Open settings" rows: hint "Opens your phone's settings" [P].

### M61 · Delete my account (S11-Privacy#2, #3; to be redrawn, S0-143)
- Headings: "Delete my account" (1) → "Settle these first", "What happens" (2).
- Blockers: each a `text` with its own `button` "Cancel your seat on Monday 07:30" [P: the visible "Cancel" alone is ambiguous].
- E-mail field: P18 "Type your USJ e-mail to confirm"; paste and autofill allowed (checklist D-13).
- Delete button: P19 with the reason.

### M62 · Report (sheets over the chat; S11-Safety#0/#1, #2/#3)
- P9 (needs Close). Headings: "Report Karim Haddad" → "What happened?" (2); sheet 2: "Inappropriate messages".
- Rows: `button` [B]. Sheet 2: details (P18) → "Also block Karim Haddad" `checkbox` (the board and S0-127 write "Also block Karim"; APP-CONCEPT:44 asks the full name, decision r2-2, checklist X4) → the line "A moderator reviews every report. Karim Haddad isn't told who reported." → Send report; "Report sent" announced polite [P].

### M63 · Block (sheet; S11-Safety#6/#7)
- P9. Headings: "Block Karim Haddad?". Focus: title → line → Block (destructive) → Cancel.

### M64, M66, M67 · F1 at UD-READY (07:1405)

Annotations are F2 content (07:1442), so item 9 does not need these three entries; they are kept for the build.

### M64 · Settings (S11-Settings#0, #1)
- Headings: "Settings" (1) → "On this phone", "About CoUSJ" (2). Rows: P20 with their values ("Notifications, on").

### M66 · Legal document (S11-Settings#4)
- Headings: "Privacy notice" (1) → the board's h3s "What CoUSJ keeps", "Who sees what", "How long we keep it" become level 2 [B marks them h3 with nothing above].

### M67 · Help and contact (S11-Settings#2, #3)
- Headings: "Help & contact" (1) → "Questions" (2).
- Questions: `button` with `expanded` false/true; the answer follows the question in the order [P]. Contact support (`button`), Report a problem with the app (`button`, 32 dp → 8 dp hit slop).

## 3. Not drawn, so not annotated yet

M60 Download my data, M62b My reports, M63b Blocked members, M68 Not found (F2, no frame on any locked board); M02-D and M66b are F1 and need no annotation (annotations are F2 content, 07:1442). Every new frame of `checklist.md` §7.1 needs its entry once drawn: the state frames reuse P13 (offline, error over earlier data), P15 (loading) and P16 (empty, error with nothing loaded); the 320 dp, 200 %, long-text and landscape frames (on both phones where `checklist.md` §7.1 draws them, r2-1) keep the default frame's order and names and note only what changes; the EnvRibbon frames add P1.

## 4. Points this annotation set depended on: all decided in r2 (the student can overturn each)

1. The back button's name: **"Back"** on every screen (decision r2-9; checklist D-19). 05 §3.3's destination title is amended.
2. The handle's names: settled by S0-93, "Show more" / "Show less" (P7).
3. The given name alone: **the full name in every ride-context string**, including the ones S0-111, S0-115, S0-116, S0-127 and S0-131 quoted, because APP-CONCEPT ranks above them (APP-CONCEPT:44; decision r2-2, replacing r1-7; checklist D-4). Only the stop list and the map chips shorten the name ("Maya K.").
4. A single-pointer way to close task sheets: **a visible Close** (decision r2-8; checklist D-14).
5. The spoken sentences of the trip card and the stop rows, and their keys: P10's sentences are adopted (r2-16); the stop rows follow P11 (r2-3). The copy pass (D11) may reword them.
6. This document as item 9's "annotations": **accepted**, with its [P] names (decisions r1-6 and r2-16; `checklist.md` §7.3). `design-fixes.md` amends D12's "Annotated frames" (07:1356) to allow it.
7. Also decided in r2: the pin's four move actions (M17, r2-11), Home's zoom buttons (M11, r2-12), the bell on Home and Trips only (P4, r2-14), "Get help" at the bottom of every error (M01, r2-10), the day chips wrap (M16, r2-13). *(Amended Sat 2 Jan 2027, issue 1418: the Requests and Chats tabs have the bell too.)*
