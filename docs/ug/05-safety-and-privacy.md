# 05 · Safety and privacy

> Sources: 09 §9.2 (User guide, chapter 05); 05 (M09, M35, M58 to M63, M50, M64); 08 §20 (consents and retention); the app on `main` on Wed 23 Dec 2026, read in the code and its English strings. Screenshots come from the Maestro flows (09 §9.3). Written at: B52 (core draft), X5's mini-gate B80 (the Emergency part, if X5 ships), B109 (complete).

This chapter says what CoUSJ does with your information, what you can control, and what to do when something goes wrong. It starts with what the app shows today and says, section by section, what is not connected yet.

> **Status.** Read in the code on `main`. The pictures show some screens on a test phone; no other behaviour was checked on a device. **Built:** the Privacy centre, "What CoUSJ keeps about you", Consents, **Download my data**, **Delete my account**, **Report**, **Block**, **Blocked members**, **My reports**, the person card, Settings, Help & contact, and the suspended or closed account page. **Built, switched off:** the Emergency screen. This chapter is checked again against the app at B109.

## 5.1 What others see about you

- **Your name.** Another member's full name shows in every ride context (search, requests, the trip page, chat). Only the map chips and the list of stops shorten it, for example "Maya K.".
- **✓ Verified.** A small mark that means you completed one ride, as a passenger, or as a driver with someone on board, with the passenger boarded by the pickup code (chapter 04). It stays for good. A member without it shows nothing at all.
- **Your faculty** is required on the first-run **About you** page, and **Edit profile** offers no "None". You enter it on your own profile, and riders see it on your person card only, never on a trip card.
- **USJ membership** is plain text on the person card ("Signed in with a USJ account"). It is never a badge, and CoUSJ shows no role (student, teacher or staff) anywhere.
- **Your pickup point.** People searching for a ride see only an approximate area. The driver and the people in the car see the exact point. A driver's **departure** pin is different: people searching for the trip see that exact point. Choose a nearby corner or a landmark, not your front door.
- **Your home point**, if you save one (chapter 01), is seen only by you. It is in **Download my data**. A trip or request that uses it shows that point as any other pin.
- **Phone numbers and e-mail addresses** are never shown to other members.

## 5.2 Your location

CoUSJ uses your position in three places.

1. **Placing a pin.** **Use my location** places your pin near you once. The app says so before it asks: "CoUSJ can use your location once to place the pin near you. We store only the pin you confirm, never your location history. You can also drop the pin by hand." If you say no, tap the map or pick a common spot instead. The first time you allow it, your consent is recorded.
2. **Driving.** A driver shares their position with the trip's booked passengers from **Start trip** until the trip ends (chapter 04). Accepting this is a condition of offering rides. Passengers never share theirs. No history of positions is kept: only a trip's start, end and arrival are recorded.
3. **Home.** If you have already allowed location, Home reads the phone's last known position to choose what to show, and the map draws your own dot. It is neither stored nor sent.

CoUSJ asks for no background location permission. While a trip is being shared, sharing continues with a visible notification; otherwise nothing is read when you leave the app.

> **Built on `main`:** all three, and the consent records. Their behaviour was not checked on a phone.

### Consents: see them, withdraw them

Open **Profile**, then **Privacy centre**, then **Consents**. Each purpose is one row with its state and date:

| Row                   | What it shows                                                                                                           | What a tap does                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Community charter     | "Accepted v1 · date"                                                                                                    | Opens the charter                                                                         |
| Privacy notice        | "Read v\<n> · date"                                                                                                     | Opens the notice                                                                          |
| Location for pins     | Given, withdrawn or not given                                                                                           | Given: a sheet to **Withdraw**; otherwise opens your phone's settings                     |
| Live location sharing | "Needed to offer rides", with the date it was given or withdrawn; "asked when you offer one" if you have never given it | Given: a sheet to **Stop sharing**; otherwise nothing (it is asked when you offer a ride) |
| Notifications         | Given, withdrawn or not given                                                                                           | Opens your phone's settings                                                               |

Withdrawing is as easy as giving, and each sheet says what it costs:

- **Withdraw location for pins?** "CoUSJ stops using your location, to place pins and on the home map, until you turn it on again with 'Use my location' on the pin map. Apps can't turn off the phone's permission: to do that too, open Settings."
- **Stop sharing your live location?** "You won't be able to offer new rides until you accept it again. A trip already under way keeps sharing until it ends."

An app cannot change your phone's permission by itself, so a notification or location permission is switched on or off in your phone's settings; the row opens them for you. The wallet terms appear here only if the wallet extra is on (chapter 06).

> **Built on `main`:** the page, both withdrawals and the links. The page shows the app's own consent state and does not read your phone's permission state yet.

![The Consents page](img/05-consents.png)

_Test phone with fictitious data._

## 5.3 The Privacy centre

Open **Profile**, then **Privacy centre**. The rows are:

1. **What CoUSJ keeps about you.** A short list with how long each thing is kept:

   | What               | How long                                                                                                                             |
   | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
   | Your profile       | While your account exists                                                                                                            |
   | Trips and bookings | Kept without your name after 12 months, unless a report or disagreement is linked to the trip. Some other records can still name you |
   | Chats              | Read-only 7 days after the trip, deleted after 30 days unless a report or disagreement holds them                                    |
   | Live position      | Never stored; only a trip's start, end and arrival are recorded                                                                      |

2. **Consents** (5.2).
3. **Download my data** (below).
4. **Privacy notice.** The full text, with its version and date.
5. **Contact the data-protection contact.** Opens your mail app with the support address. The row shows only when the app has an address to show.
6. **Delete my account**, in red, apart from the others (below).

![The Privacy centre](img/05-privacy-centre.png)

_Test phone with fictitious data._

### Download my data

Tap **Request my data**. The page says "Preparing your file. We'll notify you." When it is ready ("Your file is ready", available until the date and time shown, about 24 hours), tap **Save or share**: your phone's share sheet opens with a ZIP file, so you can save it or send it where you choose. CoUSJ deletes its copy from your phone once you have finished with it: at the latest when the app next starts, you open this page again, ask for the file again or sign out. You can ask for one file per day. If it fails or expires, the page says so and you can ask again. A suspended or closed account can use it too.

> **Built on `main`:** the page and the server side that builds the file. Not tried on a phone.

### Delete my account

Open **Profile**, **Privacy centre**, **Delete my account**. The page says what happens. Type your USJ e-mail, then tap **Delete my account**; you may be asked to sign in again. It cannot be undone.

- Right away you are signed out on every phone, and rides and seats that have not started are cancelled (no fee, no mark). A trip in progress keeps going; if you drive it, you can finish it.
- Your account is deleted between the seventh and the tenth day, or later while a trip, a disputed seat or a mark that can still be contested is not over. No e-mail is sent.
- Finished trips, bookings, reports and moderators' decisions stay without your name; a copy of what was filed in a report keeps names until the report is deleted.
- If a report about you is still open, a suspension is running or you are banned, a one-way code with no name and no e-mail is kept, so a new account cannot start while it stands.

**While you wait.** If you sign in again before the account is deleted, the app shows only **Your account is being deleted**: the date it is deleted by (or later, as above) and what is kept. If a trip of yours is still running, **Open my trip** opens its trip day. If the app cannot check that, it says so and offers **Try again**. **Sign out** is always there.

## 5.4 Block and report

**Where to find them.** A person card has **Report** and **Block** (open it from a chat's header, the driver on your trip day or on a trip you asked for or booked, or a request). The **⋯** menu of a chat has **Report** only. The card of a driver you have not asked yet has neither.

**Block someone.** Tap **Block**. The sheet says "You won't see each other's trips, requests or messages." and lists your shared upcoming trips, which are cancelled with no penalty for either of you. Confirm with **Block**. To undo it, open **Profile**, **Blocked members**, and tap **Unblock**. Unblocking does not restore cancelled trips.

**Report someone.** Tap **Report**. To report one chat message, press and hold the other member's message (or use the screen reader action **Report message**); the same steps follow.

1. "What happened?" Pick one: _Unsafe driving_, _Harassment or threats_, _Inappropriate messages_, _Asked for cash or more money_, _Didn't respect the charter_, _Fake or impersonated profile_ or _Other_. (A _Payment problem_ row is added when the wallet is on.)
2. Add details if you like, choose **Also block** if you want to, (from a chat, you can also attach your messages), and tap **Send report**.

A moderator reviews every report and the member isn't told who reported. There is a daily limit. A moderator can warn, suspend or close an account.

**Your reports.** Open **Profile**, **My reports**. Each report shows its category, the date you sent it and one status: _Received_, _Under review_ or _Closed_. It never shows the member you reported or what was decided. A closed report is deleted 12 months after it closes (later if a contest or a held chat still needs it).

> **Built on `main`:** report, block, unblock and **My reports**. **Not built yet:** reporting one particular trip. Not seen on a phone.

## 5.5 In danger

CoUSJ does not monitor trips and has no panic button that calls anyone. If you feel unsafe, **call the emergency services: 112 (police), 140 (Red Cross) or 125 (Civil Defence)**. Then, once you are safe, report the member.

> **Built, switched off** (extra 5): the **Emergency** screen, with three large call buttons (police, Red Cross, Civil Defence) and, when you open it from a trip, **Share trip details**, which puts the trip's details, such as your driver's name and the pickup, in the phone's share sheet (the car and its plate too, once the car extra is also switched on). It is reached from the trip pages, from an hour before departure, and from Settings, once an administrator switches it on. It has not been tried on a phone as part of this guide. CoUSJ does not monitor trips. In danger, call 112.

## 5.6 If your account is suspended or closed

Instead of the app you see **Account suspended** with the end date ("Until 12 Dec"), or **Account closed**. It also names the reason's category (for example unsafe driving) when the moderator's decision has one, never the moderator's written reason. Upcoming trips and bookings were cancelled. Your sign-in is also ended, so the app may ask you to sign in again before it shows this page. The page has **Download my data**, **Delete my account**, **Help & contact** and **Sign out**. **Download my data** and **Delete my account** both work (5.3).

## 5.7 Settings, help and contact

- **Settings** (Profile, then Settings): **Notifications** and **Location** show the phone's state and open the phone's settings; **Navigation app** remembers your choice (chapter 03); **Language** reads "English · More languages later" under the word "Language"; **Privacy notice**; **About** (version, build, commit and environment, the map credits and the open-source licences).
- **Help & contact** (Profile; the welcome page has a **Help** link, and **Get help** when sign-in fails): the questions first, each opening in place (chapter 09 has the same answers), then **Contact support** and **Report a problem with the app**. Both open your mail app with the support address; if the address could not be read, the page offers **Try again**. Help and About also say where to report a problem or a person: the demo address privacy@demo.usj.test, answered within 2 working days. The message holds your app version and a support code (such as `staging-android-abc1234`) and nothing about you: no name, e-mail, id or trip.
- The **Community charter** is on Profile, and you accept it on your first run.

![The Settings page](img/05-settings.png)

_Test phone with fictitious data. To be retaken after the next app update._

> **Picture to come:** Help & contact, after the next app update.

Next: chapter 06, Extras.
