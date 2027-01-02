# 06 · Extras

> Sources: 09 §9.2 (User guide, chapter 06); APP-CONCEPT (Phase 4); 05 (M50, M57, the settings rows); `docs/features.yaml`; the settings seeded in the database on `main` on Wed 23 Dec 2026. Written at: each extra's mini-gate (B60, B67, B73, B77, B80, B88, B97; `BUILD-STEPS.md` §7), B109 (complete).

The extras are seven optional features that come after the core loop. Each one is finished and tested on its own, one at a time, and each is behind its own switch that stays **off** until its checks pass. A chapter section tells a member how to use an extra. An extra that is not shipped has no section here, except car details, the cost share, ratings, the Emergency screen, the test wallet and the comforts, described below ahead of their checks.

> **Status.** On `main` on Mon 28 Dec 2026, **no extra is switched on**, so you see none of them. Parts of some are built behind their switch: cars (not the profile photo), the cost share and **Your impact**, ratings, the Emergency screen and the **See live traffic** button. A switch for each kind of notification is built too. Most comforts are built behind their switches (section 6.7); instant booking is not finished, and the test wallet (section 6.6) is partly built. None has been tried on a phone as part of this guide. The table below is only a map of what each extra is meant to add, from the design, so you know what is coming. Details may change. Sections 6.4 (ratings) and 6.5 (Emergency) were written on 27 Dec 2026 from the code and its English strings; sections 6.1, 6.3, 6.6 and 6.7 on 28 Dec; section 6.2 on 1 Jan 2027; the others are written when their extra passes its mini-gate (B109 checks the whole chapter).

## What is planned

| #   | Extra                           | What it will add for members                                                                                                                                                                                                                                                                                                                 | Switch                                                                                                                                                              |
| --- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X1  | Profile photo and car details   | A photo on your profile, and for drivers up to three cars (model, colour, plate). Others see them only inside a ride, so a passenger can recognise the car                                                                                                                                                                                   | `features.vehicles`, `features.photos`                                                                                                                              |
| X2  | Live traffic button             | A **See live traffic** button on the trip day, which opens Google Maps' traffic layer on the trip's campus. No outside traffic provider is used, so it changes none of CoUSJ's times                                                                                                                                                         | `features.live_traffic` (off)                                                                                                                                       |
| X3  | Fair seat price, and Impact USJ | A price per seat worked out by the server from the distance, the fuel or electricity price, rush hour and the driver's own share, with a $1 minimum. The driver can lower it or make the ride free, never raise it. "How is this calculated?" shows every number. Impact USJ is a small figure (kilometres shared, CO₂ avoided, money saved) | `features.pricing`, `features.impact`                                                                                                                               |
| X4  | Ratings and reliability         | Both sides rate each other after a ride, 1 to 5 stars with optional tags. Ratings are double-blind: they count only once both sides have rated within 7 days; a rating left alone never counts. You see totals, never a single rating. Cards show reliability counts                                                                         | `features.ratings`                                                                                                                                                  |
| X5  | Emergency screen                | One tap from the trip pages and Settings: call 112, 140 or 125, work offline, and share the trip details. It does not monitor trips (chapter 05)                                                                                                                                                                                             | `features.urgence`                                                                                                                                                  |
| X6  | Wallet, in test mode            | A practice wallet: top up, hold on accept, release on arrival, and the money rules for late cancellations, no-shows and late arrivals. **Every wallet screen reads « MODE TEST »**: no real money moves, there is no card field, and USJ never holds a balance                                                                               | `features.wallet`                                                                                                                                                   |
| X7  | Comforts                        | Instant booking, "Saved rides" alerts, group chat, a switch per kind of notification, place-name search and an offline copy of your next trip                                                                                                                                                                                                | `features.instant_booking`, `features.saved_searches`, `features.group_chat`, `features.notification_preferences`, `features.place_search`, `features.offline_card` |

## 6.1 Car details (switched off)

Not switched on, and not tried on a phone. Written on Mon 28 Dec 2026 from the code and its English strings. The profile photo cannot be added in the app yet.

- **Your cars.** **My cars** on your Profile holds up to 3 cars: model (or a category if yours is not listed), year, colour and plate. One is the default.
- **Who sees the car.** People on your ride, and someone whose request is waiting, see the colour and model. Once prices are on, "How is this calculated?" also shows the make, model and year to a member looking at the trip. Your full plate is shown to passengers with a confirmed seat, until one hour after the trip, and is in the trip details you or they choose to share. Moderators see it masked.

## 6.2 Live traffic button (switched off)

Not switched on, and not tried on a phone. Written on Fri 1 Jan 2027 from the code and its English strings.

On the trip day, **See live traffic** sits under "Estimate without live traffic", for the driver and the passenger, while that line shows (a passenger whose times include traffic does not see it). It opens Google Maps with its traffic layer on the trip's campus, outside CoUSJ. CoUSJ's own map shows no traffic, and no time shown in CoUSJ changes.

## 6.3 Cost share and Your impact (switched off)

Not switched on, and not tried on a phone. Written on Mon 28 Dec 2026.

- **What you pay.** An amount per seat, worked out by CoUSJ from the distance and the fuel price. A passenger sees "at most" that amount; it is locked when you are accepted and, for that ride, can only go down. A weekly seat is priced again each week, and you are told if it went up. **How is this calculated?** shows the figures. No payment is made in the app.
- **Drivers.** You can lower the amount or make the ride free, never raise it. You need a car on your Profile to share the cost. With a car that a moderator rejected, the ride can only be published as free, and the app publishes it that way.
- **Your impact.** An estimate of the distance, fuel, CO₂ and money saved by the rides you took as a passenger. It has its own switch, so it can open before cost sharing does; money appears only when it could be worked out for every ride counted.

## 6.4 Ratings and reliability

> **Switched off today.** You see none of this. Written from the code; not tried on a phone as part of this guide.

**Rating a ride.** After a completed ride, the driver and the passenger can rate each other. **Rate** followed by the person's name appears on the trip's wrap-up and under the past trip, Home says how many rides you have to rate, and a notification asks "How was your trip?". You have 7 days.

Pick 1 to 5 stars, add any of **What went well?** if you like (a driver: _Punctual_, _Safe driving_, _Friendly_, _Clean car_; a passenger: _Punctual_, _Friendly_), and tap **Done**. **Skip** leaves it for later. There is no written comment, and each ride is rated once. If either of you has blocked the other, the ride cannot be rated.

**Counted once both have rated.** "Your rating stays hidden until … rates you too. If they do not within 7 days of the ride, it is never shown." If only one of you rates, it never counts. After 1 or 2 stars the app asks "Want to tell a moderator privately?"; **Tell a moderator** opens a report (chapter 05).

**Your figures.** **Profile**, **Ratings & reliability** shows how many ratings you have, after 3 ratings your average and how often each tag was picked, and your late cancellations, no-shows and late arrivals. The count is up to date; the average and the tags change only after at least 3 new ratings.

**What others see.** Your person card shows your average and the number of ratings once there are at least 3, and the three counts; a pending request shows the counts. The counts cover the last 12 months. Others see the same average as you; the number of ratings beside it changes only with that average, so it can be behind yours. Nobody you rate sees your stars or tags on their own: members see only totals. With few rides, someone may still guess from how the totals change. **Download my data** (chapter 05) lists the ratings you gave. Nothing happens to an account automatically, and a rating never removes **✓ Verified**.

## 6.5 Emergency screen

> **Switched off today.** You see none of this. Written from the code; not tried on a phone as part of this guide. In danger, call 112.

**Where to open it.**

- On a trip you drive or have a seat on, the red Emergency button at the top of the trip page and trip day, from an hour before departure.
- In **Settings**, the row **Emergency numbers**.
- On the page that asks you to update the app.
- A driver who interrupts a trip for an accident or an emergency is taken there.

**Call.** Tap **Police · 112**, **Red Cross · 140** or **Civil Defence · 125**. The number opens in your phone's dialler; you press call there. If the phone has no dialler, the app tells you to call the number. The numbers also open without a network, once your phone has seen the screen switched on while you were signed in.

**Share trip details.** This button shows when you open the screen from a current trip. It opens your phone's share sheet with a short text that you send to whoever you choose: the driver's name (or, for a driver, the passengers' names), the places and times, and a short trip reference. Once car details are also switched on, it names the car and plate. It does not share your live position. Without a network it uses the details the phone read earlier; if it has none, it says "We couldn't get the trip details. You can still call."

**CoUSJ does not monitor trips** and calls nobody for you.

## 6.6 Test wallet (switched off)

> **Status.** Partly built and switched off on Mon 28 Dec 2026, so you see nothing of it. It was written from the code and its English strings; nothing was tried on a phone, and its Wallet row on **Profile** shows only while the wallet is on and you have one.

The wallet holds **pretend money** for demo accounts only. Every wallet screen says "TEST MODE: fictitious money. No real payment happens." The app asks for no card or bank detail, and CoUSJ never holds real money.

- **What you see.** **Wallet** shows your test balance, what is held for your rides and the latest movements; **Held amounts** lists each seat whose price is set aside; **History** lists what changed your balance. A demo account starts with US$20.00.
- **Booking.** When your request for a priced seat is accepted, the price is set aside. If your balance is too low, the seat cannot be booked. Weekly renewals take nothing.
- **After the ride.** The driver is paid: at once when you have confirmed the ride, otherwise after an hour or a day.
- **If something goes wrong.** Cancel in time, or the driver cancels, and you get it all back. Cancel late and the driver gets half. If you are absent the driver gets the price; if the driver is absent you get it back. On a trip to campus, a driver more than 5 minutes late gets half, and more than 15 minutes late nothing, unless staff remove the mark.
- **If paid rides are paused,** whatever was held comes back and rides are free.

You cannot add or withdraw money: neither is built.

## 6.7 Comforts (switched off)

None of these is switched on, and none has been tried on a phone. This section was written on Mon 28 Dec 2026 from the code and its English strings.

- **Saved rides.** Under your search results, **Alert me about new matches** saves the ride. You can keep up to 5, and see or delete them in **Saved rides**. You are told at most once a day for each one when a new trip matches.
- **Notification types.** In **Settings**, the **Notification types** row opens a page with a switch for requests and invites, messages, trip changes and cancellations, reminders, and saved rides. Switching one off stops the phone notification; the notice still appears in the app. Safety and account notices always come through.
- **Place search.** On the pin screen, **Search for a place** moves the map to a landmark, meeting point or highway exit. You still choose the exact point yourself.
- **Offline trip card.** If you have opened **Trips** within 24 hours of a ride and the app then cannot reach the server, Home shows **Your next ride** with the names, the pickup place and the times. It says when it was saved, because it may be out of date. It is removed when you sign out. Home stops showing it shortly after the ride, and the copy on the phone is deleted later.
- **Group chat.** The driver and the passengers with a seat can write in one chat for the trip, beside the one-to-one chats. Its members see your name and your messages, except someone you have blocked or who has blocked you. You can report a message.

## How each section will be written

The other extras' sections go here when they ship; 6.1 and 6.3 to 6.7 get their screenshots and a check on a phone at their gate. Sections are numbered 6.1 to 6.7 in the order above, with the same status box as chapters 01 to 05 and screenshots from its Maestro flow. Each section will say where the extra shows up in the app, what a member can do with it, and what it costs a member (nothing, for every extra: no money is charged by CoUSJ, and the wallet is a test).

Until then, the money-related questions members ask are answered in chapter 09.

Next: chapter 09, the FAQ.
