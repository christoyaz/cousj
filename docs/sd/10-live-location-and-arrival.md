# 10 · Live location and arrival

> Sources: 08 §24 (chapter 10); 08 §8, §12.3, §20.12. Written at: B51 (core), B106 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

While driving a trip, the driver's position is shown to the booked passengers. It is sent live and never stored. This is a condition of offering rides; a passenger never shares their own position. The design is [08 §8](../design/08-security-privacy.md).

**Proof level.** The database and Realtime rules are tested on a local stack. **Nothing has been run on a phone:** background behaviour, battery, arrival detection and the Android notification are unverified, and iOS is unverified.

## Controls

| # (08 §8.1)           | What main does                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-1 start             | Only from the driver's Start trip tap, never from a push or timer (`features/live/live-start.ts`). `start_live_session` checks the driver, the trip state, the time window and the current consent. If sharing cannot start, the trip still runs.                                                                                                                                            |
| L-2 permission        | Foreground only, with a user-started Android foreground service; on iOS, only while the app is in front. Guards: [chapter 9](09-mobile-security.md).                                                                                                                                                                                                                                         |
| L-3 transport         | A Realtime Broadcast from the phone on the private topic `live:<session id>`; nothing is inserted into a table.                                                                                                                                                                                                                                                                              |
| L-4 minimisation      | Coordinates to 4 decimals, accuracy up to the next 10 m, heading to 15°; no altitude or speed; fixes less accurate than 100 m dropped; sent at most every 5 s. **At the start of a session, no coordinate is sent to passengers until the car has moved 250 m from where sharing began** (`features/live/live-position.ts`; `eta-live` below does get the position).                         |
| L-5 stop              | Arrival, completion, interruption, cancellation, last drop-off, campus reached, the time limit (planned arrival plus 30 min, at most 2 h) and the admin's kill switch `features.live_location` (`48-`, `52-`, `74-live-switch-on.test.sql`). No Stop button. Signing out on the phone stops the sending (`features/auth/sign-out-here.ts`); the server's session then ends by its own rules. |
| L-6 roster change     | A change of passengers ends the session and the driver's app opens a new one on a new topic.                                                                                                                                                                                                                                                                                                 |
| L-7 who receives      | Confirmed or boarded passengers of the trip, while the session is active. A block between the two hides it. Staff receive no position (`private.rls_live_topic`, `56-live-read-blocks.test.sql`, `tools/realtime/user-topic.int.test.ts`).                                                                                                                                                   |
| L-8 logs              | The app logs and stores no position. The edge log records no WebSocket content and no query string. Database logs carry no bound values. The Realtime server's log level is not set by the project's configuration.                                                                                                                                                                          |
| L-9 long sessions     | The task refreshes the sign-in token while sharing.                                                                                                                                                                                                                                                                                                                                          |
| L-10 passenger notice | While the driver's position shows on the trip day, the passenger reads that it is shown only for this trip and not to record or share it (`PassengerDayRoute.test.tsx`; not tried on a phone).                                                                                                                                                                                               |

`public.live_sessions` holds only who, which trip, when it started and ended, and why. It has no coordinate or geometry column, and a database test fails if one appears (`48-live-sessions.test.sql`).

PT-LIVE-05 is partly covered: in CI, a position sent to `eta-live` and on the live channel is found in no local container log. Not searched: the route server and proxy logs, a database dump, staging, and a full route on a phone. A limited local stand-in with a distinctive position found no hit in the logs and data dump it searched ([note](../notes/b38a-switch-on.md), 22 Dec 2026). PT-LIVE-01 to 04 are covered by tests on the local stack; 05 and 06 are partial (`security/pt-coverage.yaml`).

While sharing, the driver's phone asks the `eta-live` function every 60 s or 500 m for the legs still ahead (`features/live/live-eta.ts`, `live-eta.test.ts`). The request carries the driver's position at 5 decimals (`packages/api-client/src/eta-live.ts`), from the start of the session, the start zone included. The server routes it and returns leg times; it stores nothing and logs only the outcome (`supabase/functions/eta-live/handler.ts`, `handler.test.ts`). The position message carries each stop's and the campus's arrival time, also while it carries no coordinate. Without a route server there are no times. On the trip day, a booked passenger's pickup range follows the live time of their own stop, and the status line says "Running late" once the live campus time passes the promise (`features/trip/screens/PassengerDayScreen.tsx`, component tests; not tried on a phone). The trip page, Home and search results keep planned times (B38b). The driver reads "Sharing ended (time limit)" (`useTripDayActions.test.tsx`); a passenger reads only "Sharing ended".

## Arrival detection and evidence

For trips to a campus, the driver's phone looks for arrival in the fixes it already reads while sharing: a 300 m circle round the campus point, with a 60 s stop or continued movement (`features/live/arrival-detector.ts`). No operating-system geofence is used. The driver can always tap « Arrivé »; an early detection asks the driver to confirm. Campus outlines are not built. Arrival and absence taps made without network wait in memory and are sent when it is back (`features/trip/tap-queue.ts`, `__tests__/useTripDayActions.test.tsx`; not tried on a phone). A queue that survives closing the app is not built (extra 7).

Only the event is sent, never the position. A database check accepts only these evidence keys (08 §12.3): distance and accuracy buckets, dwell seconds, mocked-position, jump and live-sharing flags, app version. A coordinate cannot be stored there.

## Late arrivals

The server compares the arrival time with the promised latest arrival. More than 5 minutes late creates a pending mark; the driver can contest within 24 hours; staff decide. The contest text is visible to the driver and staff only. No money moves (the wallet is not built). A passenger's tap and the automatic trip closing never measure lateness.

**Trust limit:** the time and the flags come from the driver's phone, so a modified app could report a false arrival. The server caps the device's dwell value and time and records flags; the contest and staff review are the remedy.

## Privacy impact of mandatory sharing

The design's DPIA note (08 §20.12) examines it: a driver cannot offer rides without sharing. The measures are the limits above, the consent asked with its own text, withdrawal at any time (applying from the next trip), the kill switch, and riding as a passenger without sharing. Legal basis and sign-off are for USJ's DPO ([Annex E](annex-e-dpia-lite.md)).

## Consent and store texts

- The consent sheet shows before the first publish and again when its text version changes; the server refuses publishing and sharing without the current version.
- **The notice text is the student's to approve and publish.** A migration publishes a demo draft only on a database already marked as staging or local (`20261223137000_b45_demo_legal_texts.sql`); the normal local stack holds a placeholder. Until a host has a published notice, drivers there cannot consent and so cannot share.
- Google Play requires a prominent in-app disclosure before the location prompt and a declaration for the foreground location service; Apple requires a clear purpose string. The iOS purpose string is in `apps/mobile/app.config.ts`. The store forms and listing texts are not submitted ([Annex F](annex-f-store-compliance.md)).

TODO(docs): the published disclosure's version and the store declarations (B106); device results (B99).
