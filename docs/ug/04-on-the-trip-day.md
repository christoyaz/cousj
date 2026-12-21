# 04 · On the trip day

> Sources: 09 §9.2 (User guide, chapter 04); 03 (trip-day and no-show rules, the settings named below); 05 (M36, M37, M42, M43); the app on `main` on Fri 18 Dec 2026. Screenshots are not added yet (09 §9.3). Written at: B52 (core draft), B109 (complete).

> **Status.** Read in the code on `main`, not run on a phone, and no pickup or ride has been tried with real people. The driver's live position on the passenger's map, automatic arrival, late marks and contests are **not built yet**; each is marked where it comes up. Times such as "5 minutes" are the design's default settings, which a USJ administrator can change.

## 4.1 Before you leave

Two notifications help: one an hour before departure and one 15 minutes before. Your upcoming trips are in **Trips**; **Home** shows the next one.

## 4.2 Chat

When a seat is accepted, a chat opens between the driver and the passenger. It lives in the **Chats** tab (**Active**, then **Past**). Phone numbers are never shown.

- Tap the box (**Message**) and type, up to 1,000 characters. A message shows **Sending**, **Sent** or **Read**; a failed one shows **Not sent** with **Retry**. **Show earlier messages** loads older ones.
- From the first hour before departure, **quick replies** save typing. Passengers: _On my way_, _I'm at the pickup_, _5 min late_, _10 min late_, _I'm in the car_, _I can't find you_. Drivers: _I'm at the pickup point_, _On my way_, _I can't find you_, and the same two delay replies.
- After the trip, and after a cancellation, the chat becomes **read-only** for a while and is then deleted, unless a report keeps it.
- The top of the chat opens the trip (**Show the trip**).

To report or block someone, see chapter 05 (not written yet).

## 4.3 The driver's trip day

Open the trip from **Trips** (or the notification). The screen shows the map and the next stop at the bottom.

1. **Next stop** names the pickup and its time. About 15 minutes before it, **I'm here** opens: tap it when you reach the pickup so the passenger is told your driver is there.
2. If the passenger does not come, **Absent** opens five minutes after the pickup time (it shows greyed with its time before that). Marking someone absent is recorded on their record.
3. **Start trip** (the main button) opens once at least one passenger has a seat. Tap it when you set off.
4. **Navigate** opens your map app (chapter 03).
5. At the campus tap **Arrived**; it opens from the departure time. Tap **Close** when the trip is over.

> **Not built yet:** sharing your live position with your booked passengers from **Start trip** until you arrive (design: foreground only, never stored; the code for it exists but is not connected to these buttons). Automatic arrival detection at the campus and the late-arrival mark are not connected either; today you tap **Arrived**.

## 4.4 The passenger's trip day

Open the trip from **Trips**.

1. The screen shows a trip card with the **Pickup** time range, **Arrives by …** and the driver; further down, **Your pickup** names the place. A status line reads: _Ride hasn't started yet_, then _On the way · live_ (the word "live" shows although the live car is not built, see below).
2. At the pickup, use the quick replies, or **Message** the driver.
3. When you get in the car, tap **I'm on board**.
4. If the driver has not come 15 minutes after the pickup time, **Driver didn't come** opens (greyed with its time before that). Tap it to report it.
5. At the campus, **I've arrived** closes your ride.

> **Built on `main`:** when the driver taps **Start trip**, you get the notification "Your driver set off".
>
> **Not built yet:** the live car on your map and the live pickup range depend on live sharing (above). The trip page still shows the planned times.

## 4.5 When something goes wrong

- **The driver cancels:** you are told, the trip shows _Cancelled by driver_, and the chat becomes read-only.
- **You are marked absent, or the driver is reported as not coming:** each side gets a notification. **Not built yet:** the in-app contest of a mark (a moderator reviews contests in the console).
- **In danger:** call the emergency services: 112 (police), 140 (Red Cross) or 125 (Civil Defence). The **Emergency** screen is an extra and is off in this draft.

Next: chapter 05, Safety and privacy (not written yet).
