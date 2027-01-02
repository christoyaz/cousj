# 03 · As a driver

> Sources: 09 §9.2 (User guide, chapter 03); 03 (publish limits, the time promise, cancellation); 05 (M16 to M21, M26, M29, M30, M31, M37); the app on `main` on Wed 23 Dec 2026. Screenshots without a map are in (09 §9.3); the ones with a map are to come. Written at: B52 (core draft), B109 (complete).

You offer a trip you already make: from your area to a USJ campus, or from a campus back. Passengers ask to join; you decide. The app never sends you somewhere you did not offer to go. The examples use **Karim**, who drives to a campus, and **Maya**, who asks for a seat.

> **Status.** Read in the code on `main`. The pictures show some screens on a test phone; no other behaviour was checked on a device. Parts marked **Not built yet** are designed only. First time here? Chapter 01 covers "Before you drive" and the live-location consent.

## 3.1 Offer a ride

Tap **Offer a ride** on **Home**. The offer has three short pages ("1 of 3" to "3 of 3"):

1. **Route and time.** Choose the campus and the direction (to the campus, or from it), then place your departure pin (for a ride to a campus, a saved **Home** point fills it in, chapter 01): a nearby corner or a landmark rather than your front door (see the pin help in chapter 02). Unlike a passenger's pickup pin, your departure pin is shown **exactly** to people searching for your trip. Pick the day (today and the next seven days) and the times:
   - **To a campus:** **Leave at** and **At \<campus> by**. The second one is your **promise**: the latest you will arrive. The page shows how long the drive usually takes at that hour ("Usually 35 min at this hour").
   - **From a campus:** **Leave \<campus> at**.
2. **Seats.** One to four seats (three by default).
3. **Review.** Check the facts, then **Publish**. (Driving times are straight-line estimates only where the road-routing server is missing or does not answer; see chapter 02.) A notice reminds you who sees what: your route, departure pin and stops are visible to signed-in USJ members searching for that campus, direction and time; stop names are shown only to people in your car.

A trip must be published at least 30 minutes before it leaves, and no more than seven days ahead. A weekly trip on today's weekday that is too close to the departure time is not refused: it starts a week later, and the review page says so. The first time you publish, the live-location consent sheet appears (chapter 01).

When the trip is published you can **Find passengers now** or **Add the return trip**.

> **Built on `main`:** the three pages, the route map on the review page, the publish, the "Trip is published" page. **Not built yet:** the instant booking row (an extra). The car and cost share rows are built but switched off (chapter 06).

![Offer a ride, step 1: start, campus, day and times](img/03-publish.png)

_Test phone with fictitious data._

![Offer a ride, step 2: the number of seats](img/03-seats.png)

_Test phone with fictitious data._

> **Picture to come:** the departure pin and step 3, the review. The screen shows a map, so it will be taken on a real phone.

![The page that says the trip is published](img/03-published.png)

_Test phone with fictitious data._

### Repeating trips

Anyone who finds one of a repeating trip's dates sees which weekdays you make it.

On the first page, switch on **Every week** to publish the same trip each week on the same weekday ("Every Monday · holidays are skipped"). New dates appear as they come within seven days. A holiday is skipped for you, and you are told. A passenger can ask for one date or for every week. When a request asks for every week, its page says so; accepting it books that date and then each new week, until the passenger stops the seat or your weekly trip ends. **Edit trip** on a repeating trip asks whether to change only that date or every week. Every week changes the times, seats and note of that date and of dates added later; other dates already made stay as they are.

> **Built on `main`:** the **Every week** switch and its summary on the review and published pages. **Cancel trip** on a repeating trip asks whether to cancel only that date or every week from now on, which stops the weekly trip. **Not built yet:** pausing a repeating trip.

## 3.2 The time promise

For a trip to a campus, your promise is the arrival time you commit to. Every request shows what the passenger's stop would do to it: **Adds 4 min · at CST 07:46, your promise 08:05**. If a stop would put you past your promise, the app warns you ("12 min after your promise") and asks you to confirm with **Accept anyway**; the late-arrival rules still apply. The promise is yours to keep; passengers see it as **Arrives by**.

## 3.3 Requests

A badge on the **Requests** tab counts the requests to answer; Home says "2 requests to answer". Open the tab: **To answer** lists them, **Sent** is for your own requests as a passenger and the invites you sent ("Your invite"), **History** for the closed ones.

Open a request to see who asks (name, **✓ Verified** mark if earned, their optional note), the map with the new stop, the detour in minutes and the new arrival time. Then **Accept** or **Decline**. The numbers come from a fresh calculation when the page opens; if the trip changed while you looked, the page says _This trip changed while you were looking_ and recalculates, so you answer on current numbers. Unanswered requests expire on their own before departure.

When you accept, the passenger is booked, a chat opens, and the passenger's other requests for the same day and direction are withdrawn.

![Requests waiting for the driver’s answer](img/03-requests.png)

_Test phone with fictitious data._

> **Picture to come:** one request with Accept and Decline. The screen shows a map, so it will be taken on a real phone.

### Find passengers and invite them

On your trip page, **Find passengers** (also **Find passengers now** right after publishing) shows members who posted a request that fits. You see each one's approximate area, never the exact point, and "Adds about N min". Choose one and tap **Invite** with their name. If the stop would break your promise, the app asks **Invite anyway?**. The passenger then accepts or declines.

> **Built on `main`:** the Requests tab, the request page with its numbers, **Accept**, **Decline**, **Accept anyway**, **Find passengers** and invites.

## 3.4 Edit or cancel

Open your trip from **Trips** (the **Driving** filter). From one hour before departure it has **Open trip day** (chapter 04). The driver's page lists the passengers and seats left, a **requests waiting** row, **Find passengers**, **Edit trip** and **Cancel trip**.

- **Edit trip** (only before the trip starts boarding): change **Seats** (never below the seats booked) and the **Note for passengers**, then **Save changes**. You can also change **Leave at** and, to a campus, **At \<campus> by**. A new time is checked first; if you would reach the campus after your promise, the app asks **Save anyway?** Your start or end place is shown but cannot be changed in the app yet; to change it, cancel the trip and publish a new one. With passengers booked, the page says how many "will be told and can cancel for free".
- **Remove a passenger:** until the trip is under way, each confirmed passenger has a red **Remove** row with their name. The sheet says what it means and that they will be told; if the removal counts as late, you choose a reason. Confirm with **Remove passenger**, or **Keep passenger**.
- **Cancel trip:** the sheet says how many passengers will be told, and whether the cancellation counts as late on your record. If it is late, you must choose a reason (car problem, emergency, illness, schedule change, other) and may add a few words that passengers see. Tap **Cancel trip** to confirm or **Keep my trip**. A cancellation less than 12 hours before departure with passengers booked counts as late.

> **Built on `main`:** both screens. **Not built yet:** changing the pin.

![My trips of a driver](img/03-my-trips.png)

_Test phone with fictitious data._

> **Picture to come:** the driver’s trip page. The screen shows a map, so it will be taken on a real phone.

## 3.5 Navigate

On the trip day, **Navigate** opens Waze, Google Maps or another map app with the stops. The app asks once, tells you that the stop locations go to the app you choose, and remembers your choice (you can change it in **Settings**). With Google Maps you can open the next stop, the next few, or all of them.

Next: [04 · On the trip day](04-on-the-trip-day.md).
