# 02 · As a passenger

> Sources: 09 §9.2 (User guide, chapter 02); 03 (the request rules and the settings named below); 05 (M11, M17, M22, M23, M26, M27, M28, M29, M31); the app on `main` on Wed 23 Dec 2026. Screenshots without a map are in (09 §9.3); the ones with a map are to come. Written at: B52 (core draft), B109 (complete).

CoUSJ looks like a taxi app but works as a carpool: you join a trip a driver already makes. Nobody is sent to fetch you. A trip always has one campus and one direction: **to** a campus or **from** it.

> **Status.** Everything below the line "Built on `main`" in each box was read in the code. The pictures show some screens on a test phone; no other behaviour was checked on a device. A sentence marked **Not built yet** describes the design only.

## 2.1 Find a ride

1. On **Home**, tap **Where to?**.
2. Pick the campus. The list has a search box, your recent campuses and **All campuses**. The list comes from the server, so a campus we open or close appears or disappears without an app update.
3. Set the direction: the card shows your starting point and the campus, with a swap control. For a trip to a campus you give the time you must **Arrive at \<campus> by**; for a trip from a campus, **Leave \<campus> at**.
4. Choose the day (today and the next seven days) and tap **Search**.

![The campus list](img/02-campus.png)

_Test phone with fictitious data._

![Where to, with the pickup point, campus and day](img/02-trip-step.png)

_Test phone with fictitious data._

> **Picture to come:** Home. The screen shows a map, so it will be taken on a real phone.

### The pickup pin

Your pickup (or drop-off) is a pin you place yourself on the map. Tap the map to move the pin; the plus and minus buttons zoom, so you never need to drag. The sheet below says where you are in one sentence ("near Kaslik, 22 minutes to the campus"). **Use my location** places the pin near you once; the app keeps only the pin you confirm, never your location history. If location is off you can still tap the map or pick a common spot; on Android, **Use my location** also offers to turn location services on. Choose a nearby corner or a landmark, not your front door: your driver and the people in the car see the exact point, but people searching see only an approximate area. Tap **Confirm this point**. If you saved a **Home** point (chapter 01), a search for a ride to a campus starts from it.

> **Built on `main`:** the campus step, the pin page, the day and time fields, the **Every week** switch, the search. **Switched off:** Saved rides (an extra, [section 6.7](06-extras.md)).
>
> **Route estimates.** Staging has had a road-routing server since 26 December 2026. Where there is none, or it does not answer, driving times, detours and arrival estimates are straight-line approximations, and the line on the map does not follow the roads. Treat those as rough.

> **Picture to come:** the pickup pin. The screen shows a map, so it will be taken on a real phone.

## 2.2 Read the results

The results read "3 drivers going to CST" (or "leaving"). They come in the order the server ranks them: the shortest detour for the driver first, then the closest time. The app never re-orders them. Each card shows the driver, the pickup range, the promised arrival time (**Arrives by**) and the seats left. When the server has only estimated the detours, the results say "Detour estimated". Tap a card to open the trip; tap the driver's row to see their person card. For a repeating trip, the driver's card on the trip page says which days it runs ("Drives this trip every Monday", or "Mon · Wed · Fri"), before you ask and after you are booked. The card opened from the trip day, a chat or a request does not show this line.

If nothing matches, the page says so and names your window ("No driver matches yet for 07:30 – 08:30 to CST.").

> **Picture to come:** the search results. The screen shows a map, so it will be taken on a real phone.

### Post my request and invites

At the bottom of the results, **Post my request** tells drivers what you need. The sheet shows your route and time, takes an optional **Note to drivers**, and **Post my request** sends it; the app answers "Request posted". A matching driver sees only your area, never your exact point, and can invite you. Your posted request is in **Requests**, under **Sent** ("Your ride request", "Waiting for invites"), where **Remove my request**, then **Remove request** to confirm, takes it back; any invite to it is cancelled. You can have only a limited number of open requests, and of posts per day.

An invite shows in **Requests** and on **Home**. Open it to see your pickup time range and the arrival time, then **Accept** or **Decline**. If the trip changed since the invite was sent, the invite closes and the driver can invite you again.

A **✓ Verified** mark next to a name means that member has completed a ride (as a passenger, or as a driver with a passenger on board) in which the passenger was boarded with the pickup code (chapter 04). It stays for good and is not a USJ badge. A member without the mark shows nothing at all.

## 2.3 Request a seat

1. On the trip page tap **Request a seat**.
2. The sheet shows your pickup range (for example "7:40 – 7:44 · adds 3 min for the driver"), your drop-off, and an optional **Note to the driver** (200 characters).
3. On a repeating trip, switch on **Every Monday** (the trip's weekday) if you want the seat every week. It is already on if you searched with **Every week**.
4. Tap **Request a seat** again to send it.

When the driver accepts a weekly request, this date is booked and so is each new date after it, with a "Seat renewed" notice. If a week cannot be booked (for example the car is full), you are told "Your weekly seat on … couldn't be booked", so look for another ride for that day.

You may have up to five requests open at once. When one is accepted, your other requests for the same day and direction are withdrawn for you ("Withdrawn automatically: another request was accepted"). A request closes by itself after 12 hours, or 15 minutes before the trip leaves, whichever is first, and you cannot request a trip that leaves in less than 15 minutes.

Follow it in the **Requests** tab, under **Sent**. Each request is **Pending**, **Expired** or answered; a pending one can be taken back with **Withdraw** (on the trip page the button is **Withdraw request**). Accepted, declined and expired answers also come as notifications (2.5).

> **Built on `main`:** the request sheet, the send, the withdrawal and the Requests tab. The trip page for a requester reads the latest version of the trip.

> **Picture to come:** the trip page, the Request a seat sheet and the pending request. The screen shows a map, so it will be taken on a real phone.

## 2.4 After the driver accepts

- You are **booked**: the trip shows in **Trips** (Upcoming) as _Confirmed_ (the trip page says _You're booked_) and a **chat** with the driver opens (chapter 04).
- If the driver changes the trip later, you are told and the row says _Changed · review_. On the trip page, the change opens in a sheet ("Karim Haddad changed Monday's trip", with the actual name and day) that lists the net changes since you last kept your seat: choose **Keep my seat** or **Cancel for free**.
- From one hour before departure, the trip page has **Open trip day**, which opens the trip-day view (chapter 04).

![My trips of a passenger, with confirmed seats](img/02-my-trips.png)

_Test phone with fictitious data._

## 2.5 Notifications

Push notifications and the inbox (the bell on Home) tell you when a request is accepted, declined or expired, when a trip is edited or cancelled, when you have a new message, and the reminders one hour and 15 minutes before departure. A push on the lock screen has a short title and, for a trip, its day and time ("Your Mon 07:30 trip has an update"); it carries no name, place or message text.

> **Built on `main`:** the inbox, its texts, and the code that registers the phone for push once notifications are on. After you send a ride request or publish a trip, while notifications are off, the app asks you to turn them on (not again for a week after Not now, and no more once you have tapped Turn on); you can also use **Profile**, **Settings**, **Notifications** to open your phone's settings; turning them on there registers the phone when you come back to the app. A push that arrives while the app is open is still listed in the phone's notifications. **Not seen:** a real push on a phone, so do not rely on push in this draft.

## 2.6 Cancel

- **Before you are accepted:** **Withdraw** in the Requests tab, or **Withdraw request** on the trip page.
- **After you are accepted:** on the trip page tap **Cancel my seat**, read the sheet and confirm (or **Keep my seat**). Less than 2 hours before departure it counts as a late cancellation and the sheet says so before you confirm; after a change by the driver that you have not yet kept, it is free. The driver is told. No money is involved while the wallet is off.
- **A weekly seat:** **Cancel my seat** asks **Only Mon 12 Oct** (that date) or **Stop my weekly seat** (that date, and no new weeks; weeks already booked stay).

> **Built on `main`:** withdrawing, cancelling a seat, and keeping or cancelling after a driver's change.

Next: [03 · As a driver](03-as-a-driver.md), or [04 · On the trip day](04-on-the-trip-day.md).
