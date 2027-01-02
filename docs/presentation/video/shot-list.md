# B111 videos: shot list (draft)

> **Draft, Wed 23 Dec 2026, for the student's review.** Scenes follow [`demo-script.md`](../demo-script.md) as it
> stands (itself a v0 draft). "In code" means the screen or page was found in this branch's sources. It does **not**
> mean it works end to end, and nothing here has been tried on a phone.

Videos (design 09 B111): the main video (3–4 min, the student's own voice, English with captions), the SEC clip and
the DEP clip. Personas are fictitious. Captions say "USJ community".

## Before any recording

- **Staging** deploys from `main` (`deploy-staging.yml` run 51973980493); the student reported on 31 Dec 2026 that
  sign-in to it was tried on a real phone on 30 Dec; no run of these scenes on a phone is recorded.
- **Legal texts:** the demo charter, privacy notice and live-location notice the student approved are published by a
  migration on staging and local (`20261223137000_b45_demo_legal_texts.sql`, `20261224205000_b43_demo_privacy_v2.sql`, `20261225355100_b43_demo_privacy_v4.sql`). USJ has not approved them.
- **Live location:** the migration `20261222100000` turns `features.live_location` on; DS-07 needs the published notice.
- **Data:** the demo seed and reset on staging (B23 part b and demo script §8 to be confirmed). Reset before each take.
- **Push:** DS-04 (and DS-09, DS-11) need push working on staging; no device evidence yet (B25, B34).
- **Devices:** **Phone** = the student's Android phone (Maya Khoury; Yara Rizk in DS-01). **Emulator** = Android
  emulator (Karim Haddad). **Browser** = console on the laptop (moderator Lina Fares). Decided by the
  student (23 Dec 2026): emulator shots are allowed and every one carries the on-screen caption "Android emulator"; it
  is never called a phone, in a caption or in the narration. Simulator shots are captioned as simulator too.
- **On screen:** keep the "STAGING · fictitious data" ribbon visible; type passwords and codes off camera; turn
  phone notifications from other apps off.

## Main video (about 3 min 50 s)

Extras X1–X7 are left out: none has passed its mini-gate. Add them only if they ship.

### Opening (10 s), voice over the app icon and title

- Record: title card, then the Welcome screen. Device: phone. Needs: nothing more.
- Caption: "CoUSJ: carpooling for the USJ community."

### DS-01 Sign in and first run (20 s), phone

- Record: Sign in → demo identity page → accept terms and 18+ → About you (faculty, campus) → "How CoUSJ works" →
  Got it. 5 s insert: a non-USJ account is refused.
- Caption: "Only USJ members can get in."
- In code: welcome, callback, charter, about-you, Home with the How-it-works sheet. First: sign-in on staging tried, Yara seeded as not onboarded.

### DS-02 Karim offers his Monday commute (30 s), emulator

- Record: Offer a ride → CST, Monday, 07:20, arrive by 08:05, Every week → seats 3 → review → Publish → Done.
- Caption: "A driver shares a trip they already make, every week."
- In code: publish route, seats, review, done. First: driver attestation done, live-location consent current.

### DS-03 Maya finds Karim and asks for a seat (40 s), phone

- Record: Where to? → CST, Monday, by 08:05 → results → Karim's person card (✓ Verified) → back → trip → Request a
  seat → note → send.
- Caption: "Find a ride, see who is verified, ask for a seat."
- In code: find, results, person card, trip, request sheet. The trip page's M26 map is not built (B31).

### DS-04 Karim answers (20 s), emulator, then phone

- Record: lock-screen push → Requests → Maya's request → Accept; phone shows the booking.
- Caption: "The driver decides."
- In code: Requests tab, request page with Accept and Decline. First: push on staging (or skip the lock-screen shots).

### DS-05 They talk in the app (15 s), phone and emulator

- Record: Chats → Monday's chat → one short message each.
- Caption: "Chat without sharing phone numbers."
- In code: chat list and conversation.

### DS-06 Another campus (15 s), phone

- Record: Where to? → CSH Humanities → Wednesday → results.
- Caption: "Every active USJ campus, same app."
- In code: find and results. First: a matching Wednesday CSH trip in the seed.

### DS-07 Trip day, live, arrival (45 s), emulator and phone side by side

- Record: both open trip day → Karim: Start trip → Navigate → back → I'm here → type Maya's code → car moves on Maya's
  map → arrival → wrap-up on both.
- Caption: "Location is shared only during the trip, with booked riders, and never stored."
- In code: trip day, navigate, pickup code, live consent sheet, live car, arrival detector, wrap-up. First: the live
  flag on, the live-location notice published, a scripted route on the emulator, today's trip placed by the reset.

### DS-08 A report, and the console decides (35 s), phone, then browser

- Record: past chat → ⋯ → Report → "Asked for cash or more money" → also block → send. Browser: Overview → open
  reports → Maya's report → Take → Warn with a reason.
- Caption: "Reports are reviewed by a person, and every action is audited."
- In code: report from the chat menu; console Overview, Reports and report detail. The audit log page is built (B20), not in this shot. First: console hosted (B18c), moderator sign-in with MFA, the seeded cash message.

### Closing (10 s), title card

- Caption: "Tried with fictitious data. Android; iOS shown only as simulator footage."
- Change "Tried" wording if any shown part was not actually run; add the iOS clause only if an iOS clip is included.

## Clips inside the pitch (demo script §6)

- **DS-01 clip (20 s), phone:** the DS-01 shot above, exported on its own.
- **SEC (60–90 s), terminal:** run `security/demo-attacks.sh` against the local stack, each refusal printed (the two wallet lines print NOT BUILT), then the `pnpm security:all` summary. Demo script §6 now says the **local** stack, so: Caption: "We attack our own
  test stack; every attempt that can run is refused." The script is on `main` (B50); a local run of 28 Dec 2026 refused every attempt that could run (`evidence/security/g-x4-attacks-2026-12-28.md`). Hide
  keys and tokens.
- **DEP (30 s), terminal and graph:** cut from B108's recording: the rebuild on a fresh VM, then the k6 morning-peak
  graph. Caption: "Rebuilt from the guide on a fresh server." **Not built:** no rehearsal yet (B108), no morning-peak load test on staging (B101); the deployment guide is not complete.

## Backup clips (Q&A; reset before each)

- **DS-09 Edits and cancellations (30–45 s), emulator and phone:** edit Monday's departure → Maya sees the change →
  Keep my seat / Cancel for free. Caption: "Plans change; riders are told." In code: trip edit, change sheet, cancel
  sheets. Needs push for the lock-screen shot.
- **DS-10 No-shows, late arrival, contests (30–45 s), emulator, phone, browser:** person cards with and without
  ✓ → mark absent → contest → console Contests. Caption: "Marks can be contested; a person decides." In code: person card,
  absent sheet, contest sheet (from the wrap-up), console Contests pages.
- **DS-11 Privacy (30–45 s), phone:** Where to? with location denied → approximate stop for a non-booked viewer →
  Privacy centre: what we keep, consents, Download my data. Caption: "Your data stays in your hands." In code: those
  pages and the export. Delete my account is built (`/privacy/delete`) but is not part of this scene.
- **DS-12 iPhone (30 s), cloud iOS simulator:** the CI videos of the `ios-lane` flows, with commit SHA. Caption: "iOS
  simulator, not a real iPhone." First: the core iOS flows green (B21, B49); do not show a screen no lane video shows.

## Production and archive

- Depends on B110 (release candidate). Record on one build; note its commit SHA.
- Captions burned in or as an `.srt`; check each against what the frame shows.
- Done when (B111): the three files are archived, SHA-256 in `evidence/index.md`, and each plays from a logged-out
  browser link. Publishing the links is the student's action.
