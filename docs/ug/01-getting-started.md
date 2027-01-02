# 01 · Getting started

> Sources: 09 §9.2 (User guide, chapter 01); 05 (screens M02, M06, M08, M09, M10 and the first-run pages); the app on `main` on Wed 23 Dec 2026, read in the code and its English strings. Screenshots come from the Maestro flows (09 §9.3). Written at: B52 (core draft), B109 (complete).

This chapter takes a new member from the first launch to the first screen they can use. The examples use two made-up members: **Maya**, who rides, and **Karim**, who drives.

> **How to read the "Status" boxes.** This is a draft written from the designs and from what is merged in the repository. It says what the code on `main` does. The pictures show some of its screens on a test phone; no other behaviour was checked on a device, and a step marked "not built yet" is designed but is not in the app today. Both are checked again at B109, with the screenshots.

## 1.1 Who can use CoUSJ

CoUSJ is a closed carpool for the USJ community. Every member confirms they are 18 or over. Only signed-in members can see or offer a ride. The welcome page says it in one line: _Only USJ members can see and offer rides._

## 1.2 Sign in

1. Open the app. The welcome page shows _Carpool with the USJ community_ and one button, **Sign in with your USJ account**.
2. Tap it. The sign-in page opens in your phone's browser; there you sign in with your USJ account, as you would for any USJ service. CoUSJ never sees your USJ password.
3. When the browser hands you back, the app shows _Signing you in…_ and then takes you on.

You sign in once; the app keeps you signed in until you sign out or the session reaches its maximum age. To sign out, open **Profile**, tap **Sign out** and confirm ("Sign out of CoUSJ?"). It signs out this phone only, and ends any live location sharing first.

Good to know:

- Sign-in needs an internet connection. Offline, the welcome page says so.
- If the app is too old you see _Update CoUSJ to continue._ with an **Update** button, and while we are doing maintenance you see _CoUSJ is under maintenance until …_.
- If a moderator has suspended or closed your account, you see that instead of the app, with the end date for a suspension and the reason's category when the moderator's decision has one. Upcoming trips and bookings are cancelled.
- During the build and the tests, the sign-in page is a stand-in run by the project, because the real USJ page is not connected yet. The steps are the same.

> **Status.** Built on `main`: the welcome page, the hand-over to the browser and back, the "Signing you in" page, the update, maintenance and account-closed pages. Only the welcome page was seen on a test phone; the real USJ page is connected only if USJ confirms it.

![The welcome page with its sign-in button](img/01-welcome.png)

_Test phone with fictitious data._

## 1.3 The first run: "Before you start"

The first time you sign in, one page comes before the app: **Before you start**. It shows the terms and conditions (the community charter) in a box you can scroll, and two boxes to tick:

- **I'm 18 or older**
- **I accept the terms and conditions**

**Continue** stays off until both are ticked. You can also **Sign out** from this page. This page is shown once, unless a new version of the texts is published; the app keeps your answer.

After it comes **About you**, where you choose your campus and faculty. Only you see your campus. You must choose both to continue on this page. You can change both later (**Profile**, **Edit profile**, **Campus** and **Faculty**), but the app no longer offers "None" for the faculty. The faculty is shown only on your person card, to people you ride with. If your profile already holds both, the page is skipped.

Then Home opens with a short sheet, **How CoUSJ works** (find or offer, request or invite, ride together). Tap **Got it** to close it.

> **Status.** Built on `main`: "Before you start", "About you" and the "How CoUSJ works" sheet. None of the three was seen on a phone.

![The charter page, as opened from Profile](img/01-charter.png)

_Test phone with fictitious data._

## 1.4 Before you drive

If you only ride, you can skip this part. The first time you tap **Publish** on a trip, the app may stop you with one more page, **Before you drive**. Tick both statements, then **Confirm**, and publish again:

- **I hold a valid driving licence**
- **The car I drive is insured**

We do not collect documents. A false statement can lead to a suspension. The page also reminds you that, when you drive, your booked passengers see your position from **Start trip** until the trip ends. You only do this once.

When you publish (after "Before you drive", if it came up), a sheet asks for your consent to share your live position while you drive (**Live location while you drive**, then **Share my location**). **Not now** closes it and nothing is published. You can change your answer later in the privacy centre (chapter 05).

> **Status.** Built on `main`: the "Before you drive" page and the live-location consent sheet. The app also asks again at **Start trip** if a newer version of the notice needs your consent. What happens to your position during a trip is in chapter 04.

![Before you drive, with its two statements to tick](img/01-before-you-drive.png)

_Test phone with fictitious data._

## 1.5 Moving around

In **Profile**, **Edit profile**, under **Your rides · only you see these**, you can save a **Home** point (and **Remove home point**). For a ride to a campus, it fills in your pickup when you search and your start when you offer a ride. Choose a nearby corner or landmark rather than your front door, because others see the point of a trip or request that uses it.

Five tabs sit at the bottom: **Home**, **Trips**, **Requests**, **Chats**, **Profile**. A small number on a tab means something needs you: requests to answer, trips to review, unread chats. The bell on Home, **Trips** and **Profile** opens your notifications.

![The Profile tab of a made-up member](img/01-profile.png)

_Test phone with fictitious data. To be retaken after the next app update._

![The Edit profile page with faculty, campus and home point](img/01-edit-profile.png)

_Test phone with fictitious data._

Next: [02 · As a passenger](02-as-a-passenger.md) or [03 · As a driver](03-as-a-driver.md).
