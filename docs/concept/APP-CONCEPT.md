# CoUSJ: app concept v2

**Status:** decided with the student over 11 question rounds, Sat 26 – Sun 27 Sep 2026; amended on Fri 2 Oct 2026 (§1: all USJ campuses in v1; §2: roles not shown, faculty optional, students-only screenshots, the map-first "Where to?" Home; then section 1 "Who people are" (names, the earned "Verified" mark, faculty on the person card, the role kept for console totals only); then the cross-check fixes of the same day: a passenger request names its campus, the demo data covers every campus, §5's profile basics drop the badge and "other campuses" leaves the later-versions list); amended by the student's answers of Mon 28 Sep 2026 (the request expiry in §2 Matching, the server in §2 Practical, when Phase 5 starts in §5) and by the hosting order of the same day (Oracle first, in §2 Practical, Server); amended by the student on Fri 16 Oct 2026 (S0-124b: faculty and campus are required, §2 and §3).
**Identity rules, Fri 2 Oct 2026 (S0-34..S0-37), cross-check of the same day:** §1 says "a signed-in member of the USJ community" (the word "verified" now belongs to the earned mark); §2 Roles adds that the role from the USJ sign-in is stored for console totals only (S0-37); §2 What others see names what removes the Verified mark (a confirmed no-show, or a moderator's warning, suspension or ban; never a late cancellation or a late arrival) and states USJ membership once as plain text ("Signed in with a USJ account"); §5 Phase 2's profile basics drop the retired "USJ verified" for the earned "Verified" mark and the person card.
**Same day, S0-38:** the student clarified that "Verified" is a milestone (one completed ride or drive, kept for good), not a score; §2 What others see updated.
**Addendum, Wed 7 Oct 2026 (ADD-AUTH, ADD-TECH, ADD-DOC):** USJ's further instructions (`00-brief-addendum-2026-10-07.md`) rank with the brief. §1 Language adds French summaries and a French quick-start for the documents; §2 Sign-in makes our own free Microsoft test directory the default and states how we read « version finale »; §2 ETAs and traffic and §6 Traffic name Mapbox, as design section 04 §3.6 decided on 27 Sep (the earlier text named Google Routes or TomTom); §5 Phase 5 names the new documents and points to the dated-start question (design index OQ-ST-28).
**Live location in the core, Thu 8 Oct 2026 (design index S0-58):** the driver's live position is shared with the trip's booked passengers from Start trip until the trip ends, and accepting it is a condition of offering rides in both directions; arrival detection at the campus and the late-arrival marks are core too, and only their refunds stay with extra 6 (the wallet). Extra 2 keeps only the traffic provider. Positions are still never stored. §2 Time promise, Map and Late arrival, §3 steps 2 and 6, and §5 Phase 2 and Phase 4 item 2 are amended. USJ is asked in the next e-mail (index OQ-EB-12; nothing is sent); if USJ refuses, sharing becomes optional again.
**Precedence:** this file wins over everything except the brief (`00-brief-verbatim.md`) and its addendum (`00-brief-addendum-2026-10-07.md`; amended Wed 7 Oct 2026, ADD-AUTH). Earlier files are reference material only where they disagree: `research/07-synthesis.md`, `PLAN.md` v4 and `ROADMAP.md` v4, all of which are week- and hour-based.
This v2 replaces v1 entirely; `AUDIT.md` records the v1-era audit.

---

## 1. The idea

**CoUSJ** is a closed, trusted carpool network for the whole USJ community.
- It is for **students, teachers and PSG staff**: the brief names all three, and the pitch leads with students.
- Only people signed in with a USJ Microsoft account can see or offer rides, so everyone in the car is a signed-in member of the USJ community.
- That is the difference from a taxi, BlaBlaCar or a WhatsApp group.

**Version 1 scope**
- **Trips:** home ↔ **any USJ campus** (all campuses; decided Fri 2 Oct 2026, was CST Mar Roukoz only), in both directions, including repeating commutes. One end is always the member's area (a pin), the other a USJ campus: no campus ↔ campus and no free destinations. Weekend trips home and events come later. The `campuses` table holds the list, so opening or closing a campus is configuration, not code.
- **Language:** English only for the app and the code; the docs are written in English, with the French parts below (amended Wed 7 Oct 2026, ADD-DOC). Translation keys stay in place, so French and Arabic can be added later. USJ is asked whether English is fine. *Amended Wed 7 Oct 2026 (ADD-DOC):* the docs stay in English in full, with French where readers start: a bilingual documentation index (« Guide de lecture »), a 1–2 page French « Synthèse » at the front of each PDF, a French member quick-start and an FR/EN glossary (design 09 §9.4). Full French guides come only if USJ asks (e-mail 2, question 4; AT-4).
- **Audience:** every signed-in member aged 18+. At sign-up, members confirm they are 18 or over; to drive, they also confirm they hold a licence and insurance. No documents are stored.

**How we build it: the quality rule.** Everything is built sequentially and surgically, in as many passes as needed. A step is done only when all of this holds:
- it is at full quality;
- the regression suite is green (nothing that worked before breaks);
- compatibility is checked (Android and iOS, older phones, small screens);
- security is checked;
- its docs are updated.

No timeline, no hour budget: steps in order, each with a "done when" check. The only dates are the fixed external ones (§7). (Since Wed 7 Oct 2026 `design/BUILD-STEPS.md` §10.3 also lists the addendum's hours, for information only; the student kept Phase 5 without a fixed date, index OQ-ST-28.)

---

## 2. Decisions

### People, identity, privacy

| Topic | Decision |
|---|---|
| Roles | Everyone has the **same rights**: anyone can ride, and anyone who attests a licence and insurance can drive. **No member role is shown in the app** (amended Fri 2 Oct 2026: the student chose "Only USJ verified"): students, teachers and PSG staff all appear the same way (amended again the same day: "Verified" is now a mark earned by a first successful trip, see What others see; the role from the USJ sign-in is stored for console totals only, never per member and never shown to members, S0-37). The app is still for the whole community the brief names. Extra powers only for **moderator** and **admin** (the brief's role-based access is met through these) |
| Sign-in | USJ Microsoft Entra ID (SSO). Until STI grants access: a **Keycloak test login** with fictitious users, plus **our own free Microsoft test directory with fake users** (the default since Wed 7 Oct 2026: the addendum allows « une authentification locale ou un environnement Microsoft Entra gratuit » for design and pre-selection, so AT-1 Branch B fires now; if the directory cannot be made, the Keycloak login alone is compliant; before Wed 7 Oct 2026 this row said "if STI says no"), so the demo shows the real Microsoft sign-in page. **Never real USJ accounts** (the brief's fictitious-data rule). The « version finale » must use USJ's Microsoft sign-in: we read it as the version deployed with STI after the selection, so the 18 Jan submission keeps the test sign-in and must be switch-ready: moving to USJ's tenant is configuration only, with no code change (design index §8; asked in e-mail 2, question 1) |
| What others see | **Full name, and (from extra 1) photo and car**, but **only inside ride contexts**: search results, requests and invites, the trip page, chat. Map chips and the stop list shorten the name to "Maya K.". **✓ Verified** is a milestone, like Instagram's check: it shows once a member has completed one ride, or one drive in which someone rode, and it stays for good. It is not a score: no-shows, late cancellations, late arrivals, reports and sanctions never remove it (they stay counts and moderation; a suspended or banned member is hidden from others anyway). Before the first completed trip nothing shows (amended Fri 2 Oct 2026, section 1: S0-35, clarified by S0-38). Being a USJ member is said once, as plain text, never as a badge: on the sign-in screen and on the person card ("Signed in with a USJ account"). There is no profile browsing or member directory. **Faculty** and campus are required to finish first run (the student's change of Fri 16 Oct 2026, S0-124b, replacing the optional faculty of 2 Oct): taken from the USJ account when its sign-in provides them, else asked, and changeable on the member's own profile; the faculty is never shown on cards and riders see it on the person card only |
| Phone numbers | **Never shown.** In-app chat only |
| Route visibility | **Open inside USJ.** Before acceptance, a searching member sees the driver's full route and the exact stops. After acceptance, everyone in the car sees every stop with names. Protection: signed-in USJ members only, plus a hint when placing the departure pin ("choose a nearby corner rather than your front door") |
| Account deletion | **Settle first, then delete.** The privacy centre lists what to end first (upcoming bookings, and later the wallet balance and holds). Money records are kept pseudonymised, as the law requires |
| Data retention | Chats are read-only 24 h after the trip and deleted after 30 days unless under report. Live-location points are never stored; only start, stop and arrival events are kept |
| Moderation | **Warn → suspend (7 or 30 days) → ban**, always a moderator's decision with a reason and an audit record. A suspended user can still export or delete their data |

### Trips, matching, map

| Topic | Decision |
|---|---|
| Two kinds of pins | **Driver trip:** a departure pin, the campus and the direction (to it or from it), seats (1–4) and the time promise. **Passenger request:** a pickup pin, the campus, the direction and the time needed. Both kinds are in the core |
| Time promise | **To a campus:** the driver sets a departure time **and a latest arrival time** (e.g. "at CST by 7:55"), and passengers see that promise. **From a campus:** the driver sets the departure time from the campus. *Amended Thu 8 Oct 2026 (S0-58):* on a trip to a campus, the passenger also sees their **estimated pickup as a 4-minute range** ("07:39–07:43 pickup", then "by 07:55", the driver's fixed promise), planned from the route before the driver taps Start trip and live after it. Times are always plain: no "≈" anywhere in the app. *Amended Fri 9 Oct 2026 (S0-63):* a time range is written with an en dash and a thin space on each side, "07:39 – 07:43 pickup", as the phones' own formatters write it, and never breaks across two lines (the rule is 07 §8). *Amended Sat 10 Oct 2026 (S0-64):* on the trip card the time stands under a small "Arrives by" label instead of "by 07:55"; the number is still the driver's promise. *Amended Sat 10 Oct 2026 (S0-65):* on the trip card the word "pickup" no longer follows the range either: a small "Pickup" label stands above the range, on one line with "Arrives by", and the range and the time share one baseline under the two labels; the line on the trip page and on trip day keeps "07:39 – 07:43 pickup · by 07:55". *Amended Sat 10 Oct 2026 (S0-66):* on the trip page, and on trip day before the pickup, the map's sheet opens with the same two rows as the card; how trip day shows the times after the pickup is still open |
| Matching | A passenger drops a pickup pin and gets the best drivers ranked by **extra detour, then time fit** (within ±30 min), then requests one. A driver sees matching passenger pins and can **invite** them. Requests: an optional note (200 characters); several pending requests are allowed, and the others are withdrawn automatically when one is accepted; a request or invite expires 15 min before departure or after 12 h, whichever comes first, and none can be sent within 15 min of departure. A trip must be published at least 30 min ahead, so it stays requestable for at least 15 min (answers of 28 Sep: was 60 min) |
| Stops | Each accepted passenger adds **their pin as a stop**, like a Google Maps waypoint, so a trip has at most as many stops as seats. When a request comes in, the driver sees the extra detour and the new ETA. **If a stop would break the promised arrival time, the driver is warned and decides** (the late penalty still applies) |
| Map | An **in-app live map** for everyone in the trip: the route, the stops, the ETA at each stop, and the driver's live position. *Amended Thu 8 Oct 2026 (S0-58):* the position is core, shared only with the trip's booked passengers from the driver's Start trip until the trip ends, never stored, and **accepting it is a condition of offering rides** (both directions); there is no pause or stop button during the trip. Passengers never share their own position (was: "from extra 2"). A **Naviguer** button opens Waze or Google Maps with all the stops for voice navigation. We build no turn-by-turn navigation ourselves |
| Home screen | **A full-screen map** of the member's area with the USJ campuses on it, and a **"Where to?"** card over it: pick a campus (recent ones first), see the drivers already making that trip, request a seat; "Offer a ride" for drivers (decided Fri 2 Oct 2026, layout A). It **looks** like a taxi app but **works** as a carpool: a passenger only joins trips that drivers already make, a driver is never sent to fetch anyone (Law 243/2012) |
| ETAs and traffic | A **traffic provider adapter**. The default is our own OSRM route adjusted by time-of-day factors (free). On top of it sits a traffic API's **free tier**: Mapbox Directions `driving-traffic` (its card-free trial; proprietary, optional, off by default, used only if spike S-TRF-1 finds Lebanese traffic data; amended Wed 7 Oct 2026, ADD-TECH: this said "Google Routes or TomTom, whichever gives the most free calls without a card; to verify", and design 04 §3.6 rejected both on 27 Sep), called only at key moments and justified in the cost table |
| Seats | 1–4 seats; one seat per member (every rider is a signed-in member) |
| Horizon | Trips can be published **up to 7 days ahead**. Repeating trips create next week's occurrences automatically; a "every Monday" booking **renews weekly** until either side stops it |
| Repeating trips | **Weekdays + one time** (e.g. Mon/Wed/Fri at 07:30), one direction per rule (the return trip is a second rule). Public and USJ holidays are skipped automatically |
| Edits | **Every edit notifies** the accepted passengers, who may then cancel for free |
| Car recognition before extra 1 | Through the chat |

### Reliability, penalties, cancellations

| Topic | Decision |
|---|---|
| Passenger cancels | Free until 2 h before departure. **Under 2 h: 50% goes to the driver** (from the wallet, once it exists) |
| Driver cancels | Passengers are always fully refunded. **Under 12 h before departure counts as a late cancellation** on the driver's record, with a short reason shown to the passengers |
| No-shows | The **driver taps "Absent"**, available 5 min after the pickup time: **100% goes to the driver**. A passenger can report "driver didn't come" (full refund plus a mark). Either side can contest within 24 h |
| Late arrival (to a campus) | Measured from the car's live location reaching the campus geofence, compared with the promised latest arrival time. **Up to 5 min late: nothing. More than 5 min: passengers get 50% back and the driver gets a "late arrival" mark. More than 15 min: full refund.** The driver can contest (e.g. an accident) within 24 h. *Amended Thu 8 Oct 2026 (S0-58):* the detection, the mark and the contest are core; the refunds come with extra 6 (the wallet). A late start is not penalised: only the promised arrival counts |
| Reliability | **Counts only**, shown on ride cards: late cancellations, no-shows, late arrivals. No automatic penalty |
| Ratings | 1–5 stars plus **positive tags** (Punctual, Safe driving, Friendly, Clean car), **double-blind** (revealed once both sides have rated, within 7 days). The average appears after 3 ratings. A rating of 1–2 stars offers a private report |

### Money

| Topic | Decision |
|---|---|
| Wallet | **An in-app carpool wallet, the only way to pay** (no cash in the app, no commission): top-up, balance, held amounts, history, **withdrawal** to Whish, OMT or a bank account. The code also supports linking a member's own licensed wallet later, if the partner prefers |
| Limits | **The legal maximum:** US$3,000 balance and US$10,000 incoming per month per person (BDL 13790 Art. 35). These are admin settings. Top-up presets $5 / $10 / $20, or a custom amount from $1; withdrawal from $1 |
| Hold and release | The seat price is **held when the driver accepts**, then **released to the driver on arrival**: arrival is detected by live location, or the driver taps "Arrivé", or the passenger taps "Bien arrivé(e)". There is a short contest window, and refunds follow the penalty rules above |
| Price | **Trip energy cost ÷ (passengers + 0.5)**, where 0.5 is the driver weight (admin-configurable). **Minimum $1.00 per paid seat**, rounded down to $0.05. The driver can lower the price or make the ride free, never raise it. The price drops as passengers join, the hold is the maximum, and **the passenger pays the price they saw** (it is locked at acceptance) |
| Energy cost | **Fuel cars and hybrids:** km × the model's L/100 km (EPA/ADEME data with real-world factors) × the day's official 95-octane price (read from IPT, cross-checked, approved by an admin), × 1.14 at rush hour. **Electric cars:** km × the model's kWh/100 km × an admin-set electricity price (default: the monthly official generator tariff) |
| Legal ceiling | A hidden cap: a trip can never collect more than the **full cost of driving it** (fuel plus wear, maintenance and depreciation, from a published per-km cost table). This keeps the app "cost sharing" and not a fare (Law 243/2012) |
| Production | Balances must sit with an **already-licensed BDL e-money partner** (lead: Suyool, which has had an agreement with USJ since 1 Oct 2025; alternative: Whish). **USJ never holds the money.** The demo uses a **MockWallet** with fictitious money and a "MODE TEST" banner |
| Driver perks | Drivers always pay half a passenger's share, keep 50% / 100% on late cancellations and no-shows, and **carpool parking priority** is proposed to USJ in the pitch |

### Other features

| Topic | Decision |
|---|---|
| Chat | 1:1 driver ↔ passenger: text plus quick replies ("I'm at the pickup", "5 min late"), no photos. It opens when the driver accepts. Group chat is extra 7 |
| Notifications | Push for every trip event (request, invite, accept, decline, edit, cancel, the T−60 and T−15 reminders (a trip published less than 60 min ahead simply has no T−60 one), new message), with **generic lock-screen text** (no name, no place; since 24 Dec 2026, by the student, it may carry the trip's day and time and, for a message, whether it is from your driver or your passenger). An in-app inbox is the source of truth |
| Urgence screen | 112 (police), 140 (Red Cross), 125 (Civil Defence), plus sharing the trip details with a contact. Labelled « Urgence », not "SOS", with no promise of monitoring |
| Impact USJ | A small figure (km shared, CO₂ avoided, money saved) in the app and on the admin stats page, added right after pricing |
| Accessibility | WCAG 2.2 AA on the core screens |
| Brand | **Full USJ branding** (the student confirms it is allowed). The official logo files and the charte graphique are requested in the e-mail. **A full UI design step comes before any screen is coded**, following USJ's brand guidelines |
| iOS | If USJ provides its Apple developer team: TestFlight on the student's iPhone. Otherwise, **cloud iOS-simulator videos** (no Mac is available). No $99 fee |

### Practical

| Topic | Decision |
|---|---|
| Workflow | **One PR per step.** Claude writes the tests first, then the code, and opens a PR with the real test output. The student checks it on the phone and **merges; Claude never merges or pushes to `main`**. Security-critical PRs (sign-in, database rules, wallet) are read line by line together. *Amended Tue 10 Nov 2026 (design index S0-148, S0-163):* since Sat 17 Oct 2026 (S0-148) Claude merges a PR once the merge rule is met, and still never pushes to `main`; since Tue 10 Nov 2026 (S0-163) the PR is opened last, with the evidence in the step record. *Amended since 9 Dec 2026: Claude merges every PR itself under `CLAUDE.md` step 10; since Tue 15 Dec 2026 under its "Landing a pull request".* |
| Accounts | On the student's **USJ address**, each with a personal recovery e-mail and 2FA, and listed in an accounts inventory for handover |
| Licence | **Apache-2.0**, repo public |
| Server | **Free options only: no paid server, no bought domain** (answers of 28 Sep; hosting order of 28 Sep: Oracle first). In order: **Oracle Cloud Always Free**, one Ampere A1 (2 OCPU / 12 GB) running the full stack 24/7 (a card is checked at sign-up, never charged; capacity can be scarce, so retry); then the **Azure for Students credit** (no card; a trimmed stack on a 07:00–23:00 timer); then **the student's PC** running the stack behind Tailscale Funnel, as the demo backup. A free hostname instead of a domain, kept stable across rebuilds so the sign-in keeps working. Everything stays $0 |
| Devices | A borrowed **Android 11+ phone, kept until February**; the PC emulator; the student's iPhone (only if USJ gives an Apple team) |
| Ownership | The project and its code belong to the student; the written approval is kept outside the repository |
| Demo data | About 40 fictitious users (students, teachers, PSG) and about 60 trips across Kesrouan, Metn and Beirut, with at least one trip to or from every campus. **Pitch screenshots, mock-ups and personas show students only** (Fri 2 Oct 2026); the seed data and tests keep the mix, and on-screen copy says "USJ community", never "students" |

---

## 3. How a trip works (the core loop)

1. **Sign in** with the USJ account. First run: confirm 18+ and accept the charter, then choose your faculty and campus (unless the USJ account gives them); to drive, also attest a licence and insurance.
2. **The driver publishes:** a departure pin, the direction, the campus, the time promise (departure + latest arrival at the campus, or departure from it), and seats. To publish, the driver accepts live-location sharing (a condition of offering rides since Thu 8 Oct 2026, S0-58). The trip can repeat on chosen weekdays. From extra 3 the price is filled in automatically and can be lowered or set to free.
3. **The passenger drops a pickup pin** (or posts a request pin). The app ranks matching drivers by detour and time. Drivers also see matching passenger pins and can invite them.
4. **Request or invite:** the other side accepts or declines. From extra 6, a paid seat needs enough wallet balance, and the amount is held on acceptance.
5. **On acceptance:** the passenger's pin becomes a stop, the route and ETAs recalculate, the chat opens, and reminders fire at T−60 and T−15.
6. **Trip day:** everyone follows the live map (the driver's live position from Start trip until the trip ends; until the driver taps Start trip the trip shows "Ride hasn't started yet", then "On the way · live", with the passenger's pickup range updating live; amended Thu 8 Oct 2026, S0-58, was "the driver's position from extra 2"); the driver taps Naviguer to open Waze or Google Maps; quick replies; the Urgence screen is one tap away.
7. **Arrival:** detected by live location, or the driver's "Arrivé" or the passenger's "Bien arrivé(e)". The late-arrival rule is checked. From extra 6 the held amount is released after the contest window. Both sides rate each other.
8. **Cancellations, no-shows, edits:** everyone is notified and the rules in §2 apply.

## 4. The pieces

- **Mobile app:** Expo / React Native + TypeScript (Android + iOS from one codebase).
- **Backend:** Supabase, open source and self-hostable at USJ: Postgres + PostGIS, row-level security on every table, RPCs for every state change, Realtime (chat, live location, status), Auth, Storage (photos), pg_cron jobs.
- **Identity:** Entra ID (production) / Keycloak and our own test Entra directory (development and demo).
- **Maps and routing:** MapLibre with OpenStreetMap tiles; our own OSRM server; the traffic-provider adapter.
- **Pricing data:** the fuel price read from IPT and cross-checked; the EPA/ADEME car-consumption seed; the electricity tariff set by an admin.
- **Wallet:** the `WalletProvider` interface with MockWallet (demo) and a licensed partner (production); an append-only double-entry ledger.
- **Notifications:** Expo Push (FCM/APNs) through an outbox, plus the in-app inbox.
- **Admin console** (web): reports and moderation, pickup-point and campus settings, fuel and electricity prices and pricing rules, cancellation and penalty rules, wallet limits and disputes, the stats page with Impact USJ.

## 5. Build order

**Step 0: design (now, before any code).** The full technical design ("how we build it") and the full UI design following USJ's brand guidelines.

**Phase 1: foundations.** Sign-in (Keycloak mock + hooks + tests), roles, the database and security rules with their tests, Realtime and push plumbing, maps, OSRM and ETAs, CI with security scans, staging, the iOS simulator lane.

**Phase 2: core, which is the brief plus the matching concept:**
- both pin types;
- matching and search;
- requests and invites;
- stops with detour, ETA and the time-promise warning;
- the in-app map with route and stops, plus Naviguer;
- live location (added Thu 8 Oct 2026, S0-58): the driver's live position for the trip's booked passengers from Start trip until the trip ends (a condition of offering rides), live ETAs and the pickup range, arrival detection at the campus and late-arrival marks;
- publish, edit and cancel, including repeating trips;
- 1:1 chat;
- notifications and reminders;
- profile basics (the full name, the earned "Verified" mark, the faculty on the member's own profile and, for riders, the person card);
- report and block with moderation;
- location consent and the privacy centre;
- recording cancellations and no-shows.

**Phase 3: core quality gate.** End-to-end tests, security scans, the core docs, a bug bash. "If we stopped here, could we submit and do well?" Nothing further starts before the answer is yes.

**Phase 4: extras, strictly one at a time,** each finished at full quality before the next:
1. Profile photo and car details (model, colour, plate).
2. The traffic provider: the live traffic hint on top of the core live ETAs, with its settings (amended Thu 8 Oct 2026, S0-58: this item was "Live location from T−15 to arrival: live ETAs, the traffic-provider adapter, arrival detection at the campus, late-arrival marks"; all but the traffic provider moved to Phase 2).
3. Fair pricing (fuel, EV electricity, rush hour, driver half-share, $1 minimum, legal cap) plus Impact USJ.
4. Double-blind ratings and reliability counts.
5. Urgence screen.
6. Wallet (MockWallet, « MODE TEST »): top-up, balance, hold on accept, release on arrival, refunds, the late-cancel, no-show and late-arrival money rules, withdrawal, limits, ledger, kill switch.
7. Comforts: instant booking, saved-search alerts, group chat, per-type notification settings, place-name search, the admin stats page, the offline trip card.

**Phase 5: polish and deliverables.** Pentest, full self-hosted install, the technical, functional, installation, deployment and operations, administration, user and security docs (the functional specification and the administration guide added Wed 7 Oct 2026, ADD-DOC), usability and stranger tests, a load test, the backup video, the deck, rehearsals, submission. It starts when the content the student wants is done, not on a date (answers of 28 Sep; since Wed 7 Oct 2026 a dated start has been proposed for the student to decide, design index OQ-ST-28); docs are updated in every step, so it stays short.

**Later versions (not v1):**
- women-only;
- a per-user impact dashboard;
- admin console extras (map picker, CSV, charts);
- French and Arabic (RTL);
- dark mode;
- weekend trips home and events.

## 6. Known constraints (honest limits for the pitch)

- **Wallet:** built and tested with fictitious money only. Going live needs a licensed partner contract, a USJ legal opinion and STI validation.
- **iOS without USJ's Apple team:** simulator videos only; no real-iPhone demo and no iOS push.
- **Traffic:** a commercial API's free tier (Mapbox, proprietary, off by default), justified; the open-source estimate (our OSRM route × time-of-day factors) is always there as the fallback (amended Wed 7 Oct 2026, ADD-TECH).
- **Open routes inside USJ:** a deliberate choice for usefulness, mitigated by USJ-only access and the departure-pin hint.

## 7. Fixed external dates

| Date | What |
|---|---|
| Mon 28 Sep, 08:30 | E-mail 1 to M. El Bitar (sent; confirmed Thu 1 Oct). E-mail 2 on the 7 Oct instructions: ~~sent Wed 7 Oct 2026~~ **not sent** (corrected Sat 17 Oct 2026 by the student); rewritten shorter with two questions added (live location, campus drop-off points), `email-el-bitar-2.md`, for the student to send |
| Fri 16 Oct | Answers wanted; unanswered questions take our defaults |
| Fri 30 Oct | The Apple answer (TestFlight or simulator videos) |
| Fri 18 Dec | Last day anything may depend on STI (USJ is closed 24 Dec – 3 Jan) |
| Thu 14 Jan 2027 | Target submission (buffer Fri 15) |
| Mon 18 Jan 2027, 13:00 | Hard deadline |
