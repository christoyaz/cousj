**DRAFT, NOT APPROVED**

# Annex F · Store-compliance texts

> Sources: 08 §24 (annexes); 08 §21. Written at: B106 (every chapter and annex; `BUILD-STEPS.md` B106).

Drafts for the project's student. **Nothing has been submitted to Google Play or the App Store**, and no store has reviewed the app. They do not claim that the app passes a store's rules. Store rules are as design 08 §21 records them; check them again before any submission. Nothing here was seen on a device.

## Where each requirement stands

| Requirement (08 §21)                                                  | State today                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in with Apple not required (institutional accounts, Apple 4.8)   | Members sign in with an institutional account only. Note below                                                                                                                                                                                                                                             |
| Account deletion in the app (Apple 5.1.1(v), Google Play)             | **Not met.** The menu shows the option, but there is no deletion page, so nothing in the app sends a request. The database side is built: it completes a request, never before the 7th day and by the 10th unless a running trip, a contested seat or a mark still open to contest holds it                |
| Web link for account deletion (Google Play)                           | **Not built.** `www/` holds the privacy notice and charter pages only, and nothing serves them yet                                                                                                                                                                                                         |
| Purpose strings and consent withdrawal                                | iOS location string below; the Privacy centre withdraws the location consents                                                                                                                                                                                                                              |
| App works without location or notifications                           | Both can be refused: pins can be placed by hand, and a driver who refuses the permission still drives without sharing. The in-app live-location consent is required to offer rides                                                                                                                         |
| Disclosure before location use                                        | The consent sheet shows the live-location notice at the first publish. At Start trip and « Share my position », it shows again before the system prompt while the phone would still ask. Not seen on a device                                                                                              |
| No emergency service built on location                                | The app has no emergency feature                                                                                                                                                                                                                                                                           |
| Background location only for its purpose (Apple 2.5.4)                | No background permission or iOS background mode. Sharing on iPhone is meant to work only while the app is open on screen                                                                                                                                                                                   |
| User content: filter, report, block, contact (Apple 1.2, Google Play) | Report and block are built. **The filter's word list ships empty**, so it blocks nothing. The help page has a support contact only when one is set; USJ's moderation contact: [to be filled in by USJ]                                                                                                     |
| Foreground service declaration and video (Google Play)                | Text drafted; **no video**                                                                                                                                                                                                                                                                                 |
| Precise-location declaration (Google Play)                            | Draft below; whether it applies to this target is not confirmed (08 §21)                                                                                                                                                                                                                                   |
| Notification permission asked in context (Android 13+)                | Asked in context, not at launch                                                                                                                                                                                                                                                                            |
| iOS privacy manifest                                                  | Declares name, e-mail address, user ID, device ID, precise location, e-mails or text messages, other user content and other data types, each linked to the member, for app functionality, no tracking. A test ties them to the data inventory (`tools/checks/ios-data-types.ts`). No iOS build was checked |

## Google Play: foreground service declaration

The text is [`docs/runbooks/play-foreground-service-declaration.md`](../runbooks/play-foreground-service-declaration.md). The student approved it as a draft only. Before any submission:

- add that the driver's position is also sent to our server, about once a minute or after 500 metres, to work out arrival times, including while it is hidden from passengers, and that the phone uses it to detect arrival;
- record the video on a real Android phone.

## Google Play: precise location declaration (draft)

> CoUSJ is a closed carpool app for the USJ community. Precise location is used only while the app is in use or during a trip the driver started: (1) once, when a member taps "Use my location" to place a pickup or departure point, which can also be placed by hand; to show the member's own position on the home map if already allowed; (2) while a driver drives a trip, to show the car to that trip's booked passengers, estimate arrival times and detect arrival at the campus. Approximate location is not enough to place a meeting point or to show passengers where the car is. The app does not request background location.

## Google Play: Data safety answers (draft)

| Data                                                   | Answer                                                                                                                                                                                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Precise location                                       | Collected. Live position: shared with the trip's passengers, processed without being stored, required for drivers on a trip they drive. Pins, stops and routes: **stored**, and shown to other members as the privacy notice describes |
| Name, e-mail address, account identifiers              | Collected, stored, required. The name is shown to other members; the e-mail only to administrators                                                                                                                                     |
| Messages and other user content (notes, reports)       | Collected, stored, optional except what a trip needs                                                                                                                                                                                   |
| Push token                                             | Collected, stored, optional; used for notifications                                                                                                                                                                                    |
| Phone number, photos, contacts, health, financial data | Not collected                                                                                                                                                                                                                          |
| Advertising, analytics, tracking                       | None                                                                                                                                                                                                                                   |
| Encrypted in transit                                   | Yes on the deployed server; the development build alone allows plain HTTP                                                                                                                                                              |
| Deletion request                                       | Cannot be answered "yes" until deletion and its web link are built                                                                                                                                                                     |

How Google's "shared" applies to the push services and map apps: [to be filled in by the project owner after reading the form's definitions].

## App Store: texts

**Location purpose string (as in the app):**

> CoUSJ uses your location only when you ask it to place a pickup or departure point, and, when you drive, to share your position with your booked passengers during the trip.

It does not mention showing your own position on the home map, arrival detection or arrival times; to be reviewed.

**Review notes (draft):**

> CoUSJ is a closed carpool app for the USJ community, a student competition project. Sign-in uses institutional accounts only, so Sign in with Apple is not offered (guideline 4.8). Demo account for review: [to be filled in by the project owner]. Drivers offer seats on trips they already make; no driver is dispatched and the app takes no payment. Location is used while the app is in use only; there is no background location mode. To see live sharing: sign in as a driver, open a published trip with an accepted passenger and tap Start trip; sign in as that passenger on a second device to see the car. Users can report and block other members.

**Privacy labels (draft):** linked to the user, for app functionality, no tracking: name, e-mail address, user ID, device ID, precise location, messages and other user content. The app's privacy manifest also declares other data types; reconcile the two before submission.

The manifest also declares **other data types** (faculty, home campus, consents, blocks and similar), which the draft labels above do not list: add them before any submission.

## Open before any submission

1. Build the account-deletion screen in the app and the web link.
2. Fill the filter's word list, the support contact and the moderation contact.
3. Bring the privacy labels into line with the privacy manifest.
4. Record the video; run on devices. No iPhone behaviour of sharing has been checked.
5. Demo review account, privacy notice web address and store accounts: [to be filled in by the project owner].
