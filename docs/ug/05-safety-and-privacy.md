# 05 · Safety and privacy

> Sources: 09 §9.2 (User guide, chapter 05); 05 (M09, M35, M58 to M63, M50, M64); 08 §20 (consents and retention); the app on `main` on Fri 18 Dec 2026, read in the code and its English strings. Screenshots are not added yet (09 §9.3). Written at: B52 (core draft), X5's mini-gate B80 (the Emergency part, if X5 ships), B109 (complete).

This chapter says what CoUSJ does with your information, what you can control, and what to do when something goes wrong. It starts with what the app shows today and says, section by section, what is not connected yet.

> **Status.** Read in the code on `main`, not run on a phone. **Built:** the Privacy centre, its "What CoUSJ keeps about you" list and the Consents page (with the two withdrawals), the Profile rows, Settings, Help and contact, and the suspended or closed account page. **Not built yet:** Block and Report (the sheets exist but are not connected, so the buttons end on a "not found" page), the lists "Blocked members" and "My reports" (their two rows are on Profile but end on the same "not found" page), **Download my data**, **Delete my account**, and the Emergency screen. Each is marked where it comes up. This chapter is checked again against the app at B109.

## 5.1 What others see about you

- **Your name.** Another member's full name shows in every ride context (search, requests, the trip page, chat). Only the map chips and the list of stops shorten it, for example "Maya K.".
- **✓ Verified.** A small mark that means you completed one ride, as a passenger, or as a driver with someone on board. It stays for good. A member without it shows nothing at all.
- **Your faculty** is optional. You enter it on your own profile, and riders see it on your person card only, never on a trip card.
- **USJ membership** is plain text on the person card ("Signed in with a USJ account"). It is never a badge, and CoUSJ shows no role (student, teacher or staff) anywhere.
- **Your pickup point.** People searching for a ride see only an approximate area. The driver and the people in the car see the exact point. Choose a nearby corner or a landmark, not your front door.
- **Phone numbers and e-mail addresses** are never shown to other members.

## 5.2 Your location

CoUSJ uses your position in two places, and only while the app is open on the screen.

1. **Placing a pin.** **Use my location** places your pin near you once. The app says so before it asks: "CoUSJ can use your location once to place the pin near you. We store only the pin you confirm, never your location history. You can also drop the pin by hand." If you say no, tap the map or pick a common spot instead. The first time you allow it, your consent is recorded.
2. **Driving.** A driver shares their position with the trip's booked passengers from **Start trip** until the trip ends. Accepting this is a condition of offering rides. Passengers never share theirs. The position is never stored: only a trip's start, end and arrival are recorded.

CoUSJ has no background location: if you leave the app, nothing is read.

> **Built on `main`:** the pin's one-time location and its consent record, and the consent the driver gives when publishing (chapter 03). **Not built yet:** sharing the driver's position from **Start trip** (chapter 04).

### Consents: see them, withdraw them

Open **Profile**, then **Privacy centre**, then **Consents**. Each purpose is one row with its state and date:

| Row                   | What it shows                                                                                                           | What a tap does                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Community charter     | "Accepted v1 · date"                                                                                                    | Opens the charter                                                                         |
| Privacy notice        | "Read v1 · date"                                                                                                        | Opens the notice                                                                          |
| Location for pins     | Given, withdrawn or not given                                                                                           | Given: a sheet to **Withdraw**; otherwise opens your phone's settings                     |
| Live location sharing | "Needed to offer rides", with the date it was given or withdrawn; "asked when you offer one" if you have never given it | Given: a sheet to **Stop sharing**; otherwise nothing (it is asked when you offer a ride) |
| Notifications         | Given, withdrawn or not given                                                                                           | Opens your phone's settings                                                               |

Withdrawing is as easy as giving, and each sheet says what it costs:

- **Withdraw location for pins?** "CoUSJ stops using your location to place pins. Apps can't turn off the phone's permission: to do that too, open Settings."
- **Stop sharing your live location?** "You won't be able to offer new rides until you accept it again. A trip already under way keeps sharing until it ends."

An app cannot change your phone's permission by itself, so a notification or location permission is switched on or off in your phone's settings; the row opens them for you. The wallet terms appear here only if the wallet extra is on (chapter 06).

> **Built on `main`:** the page, both withdrawals and the links. The page shows the app's own consent state and does not read your phone's permission state yet.

## 5.3 The Privacy centre

Open **Profile**, then **Privacy centre**. The rows are:

1. **What CoUSJ keeps about you.** A short list with how long each thing is kept:

   | What               | How long                                                                          |
   | ------------------ | --------------------------------------------------------------------------------- |
   | Your profile       | While your account exists                                                         |
   | Trips and bookings | Kept without your name after 12 months                                            |
   | Chats              | Read-only 7 days after the trip, deleted after 30 days unless a report holds them |
   | Live position      | Never stored; only a trip's start, end and arrival are recorded                   |

2. **Consents** (5.2).
3. **Download my data.** Not built yet (below).
4. **Privacy notice.** The full text, with its version and date.
5. **Contact the data-protection contact.** Opens your mail app with the support address. The row shows only when the app has an address to show.
6. **Delete my account**, in red, apart from the others. Not built yet (below).

### Download my data

Not built yet. The design: you ask once, the app says "Preparing your file", and a notification tells you when it is ready. You then save or share it (a JSON file with a short readme). One export is allowed per 24 hours, and the app keeps no copy of the file. On a suspended or closed account the same row is on the account page (5.6).

### Delete my account

Not built yet, and the design still has open points, so this section only says what is settled:

- You can always start a deletion, including when your account is suspended.
- You confirm by typing your USJ e-mail and signing in again; it cannot be undone.
- Your profile, photo, cars, consents, push tokens, blocks and messages are deleted. Reports under review, and money records if the wallet is ever on, are kept without your name as the law requires.
- Anything that cannot end at once (a trip in progress, an open contest, a held amount) delays the deletion until it clears. The page shows the expected date when there is one.
- Signing in again later creates a new, empty account.

## 5.4 Block and report

> **Not built yet.** The Person card has **Report** and **Block** buttons, and the sheets are written, but the pages behind them are not connected: today a tap ends on a "not found" page. The server side exists. Until the app part lands, use **Help and contact** (5.7) to tell the team about a problem. In danger, call the emergency services (5.5).

What the design says you will be able to do:

**Block someone.** From a person card (a chat opens the card from its header), tap **Block**. The sheet says: "You won't see each other's trips, requests or messages." It lists your shared upcoming trips, which are cancelled with no penalty for either of you, and the other member is told only that a trip was cancelled, not why. Confirm with **Block**. To undo it, open **Profile**, then **Blocked members**, and tap **Unblock**. You can block someone you share a ride context with (a trip, a request or a chat).

**Report someone.** Tap **Report** on a person card.

1. "What happened?" Pick one: _Unsafe driving_, _Harassment or threats_, _Inappropriate messages_, _Asked for cash or more money_, _Didn't respect the charter_, _Fake or impersonated profile_ or _Other_. (A _Payment problem_ row is added when the wallet is on.)
2. Add details if you like (up to 1,000 characters), choose **Also block** if you want to, and tap **Send report**.

The sheet reminds you that a moderator reviews every report and that the member isn't told who reported. There is a daily limit; past it, the app says "You've sent too many reports today. Try again tomorrow." Under **Profile**, then **My reports**, each report shows only its status: _Received_, _Under review_ or _Closed_. You are not told what the moderator decided about the other member. A moderator can warn, suspend or close an account.

## 5.5 In danger

CoUSJ does not monitor trips and has no panic button that calls anyone. If you feel unsafe, **call the emergency services: 112 (police), 140 (Red Cross) or 125 (Civil Defence)**. Then, once you are safe, report the member.

> **Not built yet:** the **Emergency** screen (extra 5): three large call buttons that work with no connection, and a **Share trip details** button that gives your driver's name, the car and the pickup in the phone's share sheet. It will be reachable from the trip pages and from Settings. It is not built. It will say "CoUSJ does not monitor trips. In danger, call 112."

## 5.6 If your account is suspended or closed

Instead of the app you see **Account suspended** with the end date and the reason ("Until 12 Dec · Reason: unsafe driving"), or **Account closed** with the reason. Upcoming trips and bookings were cancelled. Only the reason category is shown, never a moderator's own words. The page has **Download my data**, **Delete my account**, **Help and contact** and **Sign out**. Today the first two rows end on a "not found" page (5.3).

## 5.7 Settings, help and contact

- **Settings** (Profile, then Settings): **Notifications** and **Location** show the phone's state and open the phone's settings; **Navigation app** remembers your choice (chapter 03); **Language** reads "English" with "More languages later" under it; **Privacy notice**; **About** (version, build, commit and environment; the licences and map credits are not added yet).
- **Help and contact** (Profile; the welcome page shows a **Get help** link when sign-in fails): the questions first, each opening in place (chapter 09 has the same answers), then **Contact support** and **Report a problem with the app**. Both open your mail app with the support address. The message holds your app version and a support code (such as `staging-android-abc1234`) and nothing about you: no name, e-mail, id or trip.
- The **Community charter** is on Profile, and you accept it on your first run.

Next: chapter 06, Extras.
