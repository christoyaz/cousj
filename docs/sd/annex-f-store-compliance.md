**DRAFT, NOT APPROVED**

# Annex F · Store-compliance texts

> Sources: 08 §24 (annexes); 08 §21. Written at: B106 (every chapter and annex; `BUILD-STEPS.md` B106).

Drafts for the project's student. **Nothing has been submitted to Google Play or the App Store**, and no store has reviewed the app. They do not claim that the app passes a store's rules. Store rules are as design 08 §21 records them; check them again before any submission. Nothing here was seen on a device. Two pieces of wording are approved and marked so; the rest is draft.

## Where each requirement stands

| Requirement (08 §21)                                                  | State today                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in with Apple not required (institutional accounts, Apple 4.8)   | Members sign in with an institutional account only. Note in the review notes below                                                                                                                                                                                                                                            |
| Account deletion in the app (Apple 5.1.1(v), Google Play)             | Built: Profile, Privacy centre, "Delete my account". The database completes a request, never before the 7th day and by the 10th unless a running trip, a contested seat or a mark still open to contest holds it. Not tried on a phone                                                                                        |
| Web link for account deletion (Google Play)                           | **Not published.** The page is written (`www-pending/delete-account/`); a deploy does not copy it                                                                                                                                                                                                                             |
| Privacy policy at a web address                                       | Pages of the privacy notice and charter are in `www/`; the deploy script copies them to the staging host. This annex records no check of the address. The texts are approved for the demo only                                                                                                                                |
| Purpose strings and consent withdrawal                                | iOS location string below; the Privacy centre withdraws the location consents                                                                                                                                                                                                                                                 |
| App works without location or notifications                           | Both system permissions can be refused: pins can be placed by hand, and a driver who refuses the permission still drives without sharing. The in-app live-location consent is required to offer rides, which a store reviewer could read as forcing location sharing                                                          |
| Disclosure before location use                                        | The consent sheet shows the live-location notice at the first publish. At Start trip and « Share my position », it shows again before the system prompt while the phone would still ask. Not seen on a device                                                                                                                 |
| No emergency service built on location                                | An Emergency screen (call numbers, share trip details) is built and **switched off**. It does not read the phone's position                                                                                                                                                                                                   |
| Background location only for its purpose (Apple 2.5.4)                | No background location permission and no iOS background mode. Android uses a foreground service during the driver's trip. Sharing on iPhone is meant to work only while the app is open on screen                                                                                                                             |
| User content: filter, report, block, contact (Apple 1.2, Google Play) | Report and block are built. **The filter's word list ships empty**, so it blocks nothing until filled. The help page has a support contact only when one is set, and the setting ships empty; USJ's moderation contact: [to be filled in by USJ]                                                                              |
| Foreground service declaration and video (Google Play)                | Text drafted, its two location sentences approved; **no video**                                                                                                                                                                                                                                                               |
| Precise-location declaration (Google Play)                            | Draft below; whether it applies to this target is not confirmed (08 §21)                                                                                                                                                                                                                                                      |
| Notification permission asked in context (Android 13+)                | Asked in context, not at launch                                                                                                                                                                                                                                                                                               |
| iOS privacy manifest                                                  | Declares name, e-mail address, user ID, device ID, precise location, e-mails or text messages, other user content and other data types, each linked to the member, for app functionality, no tracking. A test ties them to the data inventory (`tools/checks/ios-data-types.ts`). This annex records no check of an iOS build |

## Google Play: foreground service declaration

The draft text is [`docs/runbooks/play-foreground-service-declaration.md`](../runbooks/play-foreground-service-declaration.md). The student approved, word for word, on Thu 24 Dec 2026, its two location sentences (who sees the position on the map, and that it is sent to our server):

> one position sent about every 5 to 30 seconds, which only the trip's booked passengers see on the map, through a private channel that exists for that trip.

> The driver's position is also sent to our server to work out arrival times, which the booked passengers receive, also while the position is hidden.

The runbook holds both sentences. Still open:

- the rest of the text is a draft for the student to approve;
- the [Play check](../gates/G-C-play-check.md) asks for a sentence on what happens to the user if the service is interrupted, and for the use-case choice;
- the same check reads the code as sending about every 10 to 30 seconds, not 5 to 30. The approved sentence is left as approved; a change goes back to the student;
- record the video on a real Android phone.

## Google Play: precise location declaration (draft)

> CoUSJ is a closed carpool app for the USJ community. Precise location is used only while the app is in use or during a trip the driver started: (1) once, when a member taps "Use my location" to place a pickup or departure point, which can also be placed by hand; to show the member's own position on the home map if already allowed; (2) while a driver drives a trip, to show the car to that trip's booked passengers, estimate arrival times and detect arrival at the campus. Approximate location is not enough to place a meeting point or to show passengers where the car is. The app does not request background location.

## Google Play: Data safety answers (draft)

These describe the app with the extras switched off.

| Data                                                   | Answer                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Precise location                                       | Collected. Live position: shared with the trip's passengers, processed without being stored, required for drivers on a trip they drive. Pins, stops and routes: **stored**, and shown to other members as the privacy notice describes. A saved home point: **stored**, shown only to the member who saved it |
| Name, e-mail address, account identifiers              | Collected, stored, required. The name is shown to other members; the e-mail only to administrators                                                                                                                                                                                                            |
| Messages and other user content (notes, reports)       | Collected, stored, optional except what a trip needs                                                                                                                                                                                                                                                          |
| Push token and device identifiers                      | Collected, stored, optional; used for notifications                                                                                                                                                                                                                                                           |
| Phone number, photos, contacts, health, financial data | Not collected                                                                                                                                                                                                                                                                                                 |
| Advertising, analytics, tracking                       | None                                                                                                                                                                                                                                                                                                          |
| Encrypted in transit                                   | Yes on the deployed server; the development build alone allows plain HTTP                                                                                                                                                                                                                                     |
| Deletion request                                       | In the app: built. The web link Google asks for is not published, so this cannot be answered "yes" yet                                                                                                                                                                                                        |
| Other data types and app activity                      | Collected, linked to the member, for app functionality: faculty, home campus, consents, blocks, trips, requests, bookings and reliability records. The exact Google categories are to be chosen at submission                                                                                                 |

How Google's "shared" applies to the push services and map apps: [to be filled in by the project owner after reading the form's definitions]. Turning on cars or photos changes these answers.

## App Store: texts

**Location purpose string (as in the app):**

> CoUSJ uses your location only when you ask it to place a pickup or departure point, and, when you drive, to share your position with your booked passengers during the trip.

It does not mention showing your own position on the home map, arrival detection or arrival times; to be reviewed.

**Review notes (draft):**

> CoUSJ is a closed carpool app for the USJ community, a student competition project. Sign-in uses institutional accounts only, so Sign in with Apple is not offered (guideline 4.8). Demo account for review: [to be filled in by the project owner]. Drivers offer seats on trips they already make; no driver is dispatched and the app takes no payment. Location is used while the app is in use only; there is no background location mode. To see live sharing: sign in as a driver, open a published trip with an accepted passenger and tap Start trip; sign in as that passenger on a second device to see the car. Users can report and block other members.

**Privacy labels** (approved by the student on Thu 24 Dec 2026; not entered in any store): linked to the user, for app functionality, no tracking: name, e-mail address, user ID, device ID, precise location, messages, other user content and other data types (faculty, home campus, consents, blocks and similar). This is the list the app's privacy manifest declares.

## Open before any submission

1. Publish the web page for account deletion; try the deletion screen on a phone.
2. Fill the filter's word list, the support contact and the moderation contact.
3. Record the video; run on devices. No iPhone behaviour of sharing has been checked.
4. Demo review account, privacy notice web address and store accounts: [to be filled in by the project owner].
