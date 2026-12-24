# G-C Google Play check: what the Android app really declares and does

**Read on Thu 24 Dec 2026 against `main` at `df8d5b7b`. Not legal advice. Nothing here has been submitted; the store texts
stay drafts the student approves.** The Google pages below were read through a fetch tool that returns stored copies (the
dates on each are in the table at the end). Store rules change: read the page again before submission.

This is the by-hand stand-in for S0-144's "`play-policy-insights` run once". The skill itself was **not** run (it lives in
Google's Android skills repository, which this session may not read). Instead the generated Android app manifest and the
manifests of every linked library were read, and the code that starts the location service. Not done: a Gradle build
and a merged-manifest dump (no Android SDK here; `dl.google.com` is not reachable), so the merged list below is built by
reading, not by Android's merger. Only a build proves it (`./gradlew :app:processReleaseMainManifest`, or Play
Console's own "app bundle explorer" after the first upload).

## Method

1. `APP_ENV=production expo prebuild -p android --no-install` in `apps/mobile` (output in the git-ignored `android/`,
   deleted afterwards): the app's own `AndroidManifest.xml`.
2. `expo-modules-autolinking resolve -p android --json` and `apps/mobile/package.json`: the 32 linked Android modules;
   each module's `src/main/AndroidManifest.xml` read for permissions, services, receivers, providers and features.
3. The code: `features/live/live-task.ts` (service start), `live-readiness.ts` (permission request),
   `lib/push-native.ts` (push registration).

## The permissions the release app ends with (by reading)

| Permission                                                                                                                                               | Where it comes from                              | Kept?                             | Play meaning                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `INTERNET`                                                                                                                                               | app, MapLibre, file system                       | yes                               | none                                                                                                               |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`                                                                                                         | `expo-location`, MapLibre                        | yes                               | Runtime location permission. Asked **foreground only** (`requestForegroundPermissionsAsync`), never "always"       |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`                                                                                                      | `expo-location` plugin (`app.config.ts`)         | yes                               | The foreground service declaration (below)                                                                         |
| `POST_NOTIFICATIONS`                                                                                                                                     | `expo-notifications`                             | yes                               | Android 13+ runtime prompt, asked in context after the first request or publish (08 §21)                           |
| `ACCESS_BACKGROUND_LOCATION`                                                                                                                             | `blockedPermissions`                             | **removed** (`tools:node=remove`) | No background-location declaration is needed, and none is made                                                     |
| `RECEIVE_BOOT_COMPLETED`                                                                                                                                 | `expo-notifications` (library manifest)          | **removed**                       | The task manager's persisted job needed it: PR 847 patches the module so its job is not persisted (ADR 0030)       |
| `READ/WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`, `VIBRATE`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, `ACCESS_WIFI_STATE`, the launcher-badge permissions | Expo template, `expo-file-system`, badge library | **removed**                       | Nothing sensitive is left. (No photos, contacts, microphone, camera, SMS, calls, accounts, or "all files" access.) |

Also in the app: one `<queries>` entry (an `https` VIEW intent, to open links) and no `QUERY_ALL_PACKAGES`.
Target SDK 36 (the React Native Gradle default, `targetSdk` in `react-native/gradle/libs.versions.toml`; no override in `app.config.ts`); `minSdkVersion` 26. `usesCleartextTraffic` is
false in the release manifest.

Two things that look odd and are not a problem:

- `expo-task-manager` and `expo-notifications` keep their `BOOT_COMPLETED` receivers in the manifest. Without the
  permission Android never delivers that broadcast to the app, so they never run at boot.
- `expo-dev-launcher` and `expo-dev-menu` have `debug` and `disableInRelease` source sets: their activities and the
  multicast permission are in the debug manifest only, not in a release build.

## Foreground service (Play Console: App content, foreground service permissions)

What Play's page asks (stored copy of 20 Dec 2026): declare each service type in the manifest, give a description, the
user impact if the task is deferred or interrupted, a **video of the steps the user takes to trigger it**, and a use case
from Google's list. For `location`, the page names "ride tracking" under navigation use, and says users are aware if they
start the action themselves or see a notification.

| Item                           | The app                                                                                                                                                       | State       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Type in the manifest           | `LocationTaskService` (`expo-location`) has `android:foregroundServiceType="location"`, `exported=false`                                                      | Met         |
| Permissions                    | `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION`, plus the runtime fine/coarse location grant                                                           | Met         |
| User starts it                 | Only the driver's **Start trip** tap, or « Tap to share it » on the strip that returns after a reopen (design 08 L-2); the in-app notice (PR 855) comes first | Met in code |
| User can see it                | `foregroundService` notification (title and body from `live-task.ts`), `killServiceOnDestroy: true`: swiping the app away stops sharing                       | Met in code |
| Stops by itself                | At arrival, interruption or the trip's end; no Stop button by design; the job is no longer persisted across reboot (847)                                      | Met in code |
| Description text               | `docs/runbooks/play-foreground-service-declaration.md` (draft, on `main` since PR 782)                                                                        | Draft       |
| **User impact if interrupted** | Not in the draft: add one sentence (passengers stop seeing the car; the trip itself and the booking are unaffected)                                           | **Add**     |
| Use case choice                | Not in the draft: the closest listed choice is the location type's ride-tracking / user-initiated sharing use                                                 | **Add**     |
| Video                          | Needs the phone session (B53); the draft says so. Nothing was seen on a device for this check                                                                 | Open        |
| Cadence and accuracy           | High accuracy, one fix at most every 10 s, sent to the trip's booked passengers only; the draft says "about every 5 to 30 seconds": align the text            | **Align**   |

## Location policy and background location

- No `ACCESS_BACKGROUND_LOCATION`, no geofencing API, no `expo-task-manager` job outside the foreground service
  (08 L-2; the `native-guard` CI check and the lint rule fail otherwise). So Play's background-location declaration
  does not apply. It would be a different, much stricter review.
- Prominent disclosure: the in-app notice « Share my location » (design 08 `live.disclosure`) now comes **before** the
  phone's permission prompt (PR 855). Until it lands on `main` the app asks the phone with no explanation when the consent
  is already given. Never seen on a device.
- The precise-location declaration of design 08 §21 (opens Nov 2026, mandatory from 27 Jan 2027 for the targets it covers) was not
  readable in this session: keep [U] and draft it with the foreground service text.

## Data safety against what the app really does

The draft table is in the G-C record. Checks against the code:

- **Live position.** Sent off the phone through a private channel to booked passengers, not stored, not logged. Play's
  page (stored copy of 4 Dec 2026) says data "sent off the device but only processed ephemerally", kept "no longer than
  necessary to service a specific request", **does not have to be disclosed as collected**. The draft discloses it as
  collected and ephemeral. Both are allowed; disclosing is the safer reading, but whether the relay is "only processed
  ephemerally" (design 08 L-3, L-4 and L-8: a private broadcast topic, no storage, no coordinate in any log; not tested here) is the student's call. Nothing else the app
  sends is ephemeral in that sense.
- **Pickup and departure points** are stored: precise location, collected, linked to the member: disclose.
- **Push.** The Expo push token goes to Expo's push service and to Google's FCM to deliver notifications. Whether Play counts
  these as sharing with a service provider is to confirm on the form's own help text; the labels draft says "device or other IDs".
- **No** analytics, advertising, crash-reporting or tracking SDK is in `apps/mobile/package.json`; no advertising id; the
  app declares no ads. Device model and OS version are not read: `expo-device` is used only to refuse a push token on a simulator
  (`Device.isDevice`), and the push registration sends token, platform and app version.
- **Encryption in transit:** HTTPS only (`usesCleartextTraffic=false`; `cleartext-guard`).
- **Account deletion.** Play's page: an app with account creation must offer "an in-app path to delete their app accounts"
  **and** "a web link resource" to request deletion. Neither exists on `main` (the same gap as Apple 5.1.1(v), design 08
  §20.11's `/delete-account` page is not built). Open, the biggest Play gap.

## Other Play items

| Item                        | What the app does                                                                                                                                                    | State         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| User-generated content      | In-app report and block (1:1 chat) on every member and message; chat refuses listed terms (the list ships empty); contact address decided, on a branch               | Partly        |
| App access (login required) | Production signs in with USJ's Microsoft accounts only, so Play's reviewer needs working credentials (the page says they must not expire); needs an account from USJ | Open (USJ)    |
| Privacy policy              | Play: an active URL (no PDF), linked on the store page **and** in the app, specifically covering user privacy. No approved text, no public address                   | Open          |
| Financial features          | `features.wallet` off in store builds, MockWallet only, no card field: declare "no financial features"                                                               | Met by design |
| Target audience and content | Members confirm they are 18 or older; USJ community only; not for children                                                                                           | Draft answers |
| Ads / in-app purchases      | None                                                                                                                                                                 | Met           |
| Target API level            | 36 (above Play's floor, by reading `react-native/gradle/libs.versions.toml`)                                                                                         | Met           |

## Sources and dates (stored copies read Thu 24 Dec 2026)

| Page                                                                                                        | Copy dated         |
| ----------------------------------------------------------------------------------------------------------- | ------------------ |
| Play Console help, "Understanding foreground service and full-screen intent requirements" (answer 13392821) | 20 Dec 2026 04:06Z |
| Play Console help, Data safety section (answer 11416267 on support.google.com/googleplay)                   | 4 Dec 2026 20:55Z  |
| Play Console help, "Understanding location in the background permissions" (answer 9799150)                  | 19 Dec 2026 23:37Z |

## What still needs a person or a device

1. A Gradle build for the real merged manifest (the student's computer or CI), and a look at Play Console's own checks after the
   first upload.
2. The video of Start trip, the notification and Arrived (the demo run).
3. The student: approve the Data safety answers (the ephemeral live position), the foreground service text, the
   privacy policy URL, and ask USJ for the reviewer account.
