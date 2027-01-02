# 04 · On the trip day

> Sources: 09 §9.2 (User guide, chapter 04); 03 (trip-day and no-show rules, the settings named below); 05 (M36, M37, M42, M43); the app on `main` on Thu 24 Dec 2026. Screenshots come from the Maestro flows (09 §9.3). Written at: B52 (core draft), B109 (complete).

> **Status.** Read in the code on `main`. The pictures show some screens on a test phone; no other behaviour was checked on a device, and no pickup or ride has been tried with real people. Live location sharing, the car on the passenger's map and automatic arrival are in the code and have not been seen on a device. The live pickup time range is in the code too and has not been seen on a device either. Times such as "5 minutes" are the design's default settings, which a USJ administrator can change.

## 4.1 Before you leave

Two notifications help: one an hour before departure and one 15 minutes before. Your upcoming trips are in **Trips**; **Home** shows the next one.

## 4.2 Chat

When a seat is accepted, a chat opens between the driver and the passenger. It lives in the **Chats** tab (**Active**, then **Past**). Phone numbers are never shown.

- Tap the box (**Message**) and type, up to 1,000 characters. A message shows **Sending**, **Sent** or **Read**; a failed one shows **Not sent** with **Retry**. **Show earlier messages** loads older ones.
- A message still waiting for the network is sent later even if you leave the chat, as long as the app stays alive.
- To report one message, press and hold the other member's message, or use the screen reader action **Report message** (chapter 05).
- From the first hour before departure, **quick replies** save typing. Passengers: _On my way_, _I'm at the pickup_, _5 min late_, _10 min late_, _I'm in the car_, _I can't find you_. Drivers: _I'm at the pickup point_, _On my way_, _I can't find you_, and the same two delay replies.
- After the trip, and after a cancellation, the chat becomes **read-only** for a while and is deleted 30 days after the trip, unless a report or contest keeps it.
- The top of the chat opens the trip (**Show the trip**).

The **⋯** menu of a chat has **Report** for the other member; **Block** is on their person card (chapter 05).

![The Chats tab](img/04-chats.png)

_Test phone with fictitious data._

![A chat between a passenger and a driver](img/04-chat.png)

_Test phone with fictitious data._

![The notifications list](img/04-notifications.png)

_Test phone with fictitious data._

## 4.3 The driver's trip day

Open the trip from **Trips** (or the notification). The screen shows the map and the next stop at the bottom.

On a trip **from** a campus everyone boards at the campus, so **I'm here**, the pickup code and **Absent** appear there.

1. **Next stop** names the pickup and its time. About 15 minutes before it, **I'm here** opens: tap it when you reach the pickup so the passenger is told.
2. **Pickup code.** The passenger has a four-digit code. Ask for it, type it in **Pickup code** and tap **Board by code**. Five wrong tries lock the code; **Picked up without code** boards the passenger anyway. Only a ride boarded by code earns the **✓ Verified** mark. If the passenger already tapped **I'm on board**, you can still enter the code, or choose **Not now**.
3. If the passenger does not come, **Absent** opens five minutes after the pickup time. It asks "Mark … as absent?"; confirm with **Mark absent**. The passenger can contest it within the contest window, which the sheet names (24 hours by default).
4. **Start trip** (from 15 minutes before departure) opens once at least one passenger has a seat. Tap it when you set off; sharing your live location starts with it.
5. **Navigate** opens your map app (chapter 03).
6. At the campus the app marks your arrival from your position while you share it, or you tap **Arrived** (from the departure time). Then the wrap-up opens: one line for each passenger, and a late-arrival mark if you arrived after your promise by more than the allowed margin.

### Live location sharing

Booked passengers see your car on their map while you share. It uses the foreground location permission only, shows a notification while it runs ("Sharing your location with your passengers") so that it can continue while you use your map app, and stops when you arrive, when the trip ends or is cancelled, when you sign out, or after 2 hours at most. The position is not stored as a history. If it cannot start, a line says why (location off, permission refused, no precise location, consent needed) and the trip still runs. If the app was closed or sharing stopped, a banner says "You're not sharing your position"; tap it to share again.

## 4.4 The passenger's trip day

Open the trip from **Trips**. While the driver's position is on the map, the screen reads "The driver's position is shown to you only for this trip. Don't record or share it." If a later reload gets no answer, the trip-day page keeps what it last loaded (for both driver and passenger).

1. The screen shows the **Pickup** time range, **Arrives by …**, the driver and **Your pickup**. The status reads _Ride hasn't started yet_, then _On the way · live_ with the driver's car on the map. If the last position is old it says how old; it can also read _Sharing ended_ (with _(time limit)_ after the two-hour limit) or _Live location not shared for this trip_. While the driver shares their location, the pickup range can move with the live estimate, and the screen says if the driver is running late.
2. **Your pickup code** shows four digits. Show them to your driver when they reach you.
3. At the pickup, use the quick replies, or **Message** the driver. Tapping the driver's row opens their person card.
4. When you get in the car, tap **I'm on board**.
5. If the driver has not come 15 minutes after the pickup time, **Driver didn't come** opens. Tap it to report it.
6. At the campus, **I've arrived** closes your ride. If your driver never tapped **Start trip**, it works only when your pickup code was entered, and it closes your ride alone. The wrap-up shows your own result.

## 4.5 When something goes wrong

- **Breakdown, accident or emergency on the way (driver):** on the trip day tap **Interrupt trip**, choose **Breakdown**, **Accident**, **Emergency** or **Other**, read what it does to the booked seats and confirm. The trip ends, your passengers are told and sharing stops.
- **The driver cancels:** you are told, the trip shows _Cancelled by driver_, and the chat becomes read-only. If the driver cancelled your seat, its page says so, with the reason if one was given, and **Back to my trips**.
- **Contesting a mark:** open the finished trip; the wrap-up offers **Something's wrong?** (passenger, on an "Absent" mark) or **Contest the mark** (driver, on "the driver didn't come" or a late arrival). Choose a reason, add a note if you like and tap **Send** before the time shown. A marked seat keeps this even if the driver then interrupted the trip. A moderator decides; nothing changes until then.
- **In danger:** call the emergency services: 112 (police), 140 (Red Cross) or 125 (Civil Defence). The **Emergency** screen is an extra that is built and switched off.

Next: [chapter 05, Safety and privacy](05-safety-and-privacy.md).
