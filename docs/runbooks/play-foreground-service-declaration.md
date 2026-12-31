# Google Play: foreground service declaration (DRAFT)

**Status: draft written Wed 23 Dec 2026 on the student's decision of the same day (S0-144 question). Nothing is submitted. On Thu 24 Dec 2026 the student approved, word for word, the two location sentences under "What it does" (who sees the position on the map, and that it is sent to our server). The student reads and approves this text before anything goes to Play Console; Claude never submits it.**

This is the text for the "Foreground service permissions" declaration of Play Console (App content), for the permission `FOREGROUND_SERVICE_LOCATION` (design 08 L-2, §23's store row; the demo clip doubles as the declaration video, B48). The facts below are the design's, so a reviewer can check each against the code and the demo.

## The feature, in plain words

CoUSJ is a closed carpool app for the USJ community. A driver who offers a ride shares their position with the passengers who booked that trip, so the passengers can see the car coming. The sharing is the driver's own action, for one trip, and it stops by itself.

## Foreground service type: location

- **Why the user must see it running:** the position is shared while the app is not on screen (the driver uses a navigation app and the phone is in a holder). A foreground service with a visible notification is the only way that is honest to the driver: they always see that sharing is on.
- **What starts it:** only the driver's own tap: **Start trip**, or **Tap to share it** on the strip that comes back when the app was closed during a running trip. A consent with its disclosure sheet ("Live location", `live_location@v2`) says what is shared, with whom and for how long; it is taken when the driver publishes their first trip (publishing needs it), and asked again at Start trip only if the member withdrew it or a new version exists. The Android permission prompt for precise location while the app is in use comes before the first share. It never starts by itself, never at launch and never in the background.
- **What it does:** one position sent about every 5 to 30 seconds, which only the trip's booked passengers see on the map, through a private channel that exists for that trip. The position is not stored on the server and not logged. The first 250 m of the trip are masked. The driver's position is also sent to our server to work out arrival times, which the booked passengers receive, also while the position is hidden.
- **How it ends (no Stop button, by design):** the driver does not stop it with a button, so a passenger is never left guessing why the car vanished. Sharing ends by these rules: the driver arrives (the campus geofence, or the driver's **Arrived** tap) or, on a trip from a campus, the last passenger is dropped off; the driver **interrupts** the trip (Interrupt trip: breakdown, accident, emergency or other), which also cancels or refers the booked seats; the trip completes; the session reaches its time limit (the earlier of 30 minutes after the trip's latest or planned arrival and 2 hours after it started); the driver is suspended or banned; or an administrator turns the feature off for everyone (`features.live_location`), which ends every session at once. A trip can be cancelled only before it runs, so before any sharing starts; once it runs, the driver interrupts it instead. Signing out or closing the app stops the service and the sending on the phone, but neither is a stop rule: the trip's session stays open until one of the rules above ends it. The notification therefore has no Stop action either.
- **Never in the background:** the app requests no `ACCESS_BACKGROUND_LOCATION` and uses no geofencing API; the service runs only while the driver's trip is running and the driver started it (CI guard `native-guard`, design 08 L-2).

## Video for the reviewer (the demo clip)

1. The driver opens a published trip and taps **Start trip**; the Android permission prompt for precise location appears on a first use. The consent was taken earlier, when the driver published their first trip; the disclosure sheet comes back here only if the member withdrew it or a new version exists. To film the consent screen itself, publish a first trip on a fresh account.
2. The notification of the foreground service shows; the passenger's phone shows the car moving.
3. The driver taps **Arrived** (or **Interrupt trip**); the notification goes and the passenger sees "Sharing ended".

## Data safety form (consistent with this text)

Precise location: collected, shared with the trip's passengers, ephemeral (not stored), required for drivers on a trip they drive.

## Open points for the student

- Approve or edit this text; the Play Console fields are filled by the student.
- The video needs the phone session of the demo run (B53); this draft does not claim anything seen on a device.
