# G-C Google Play check: what the Android app really declares and does

**Read on Thu 24 Dec 2026 against `main` at `df8d5b7b`; checked again the same day against `a7ed363f` and `13c856a8`. Not legal advice. Nothing here has been submitted; the store texts
stay drafts the student approves.** The Google pages below were read through a fetch tool that returns stored copies (the
copy dates are in the last table). Store rules change: read each page again before submission.

This is the by-hand stand-in for S0-144's "`play-policy-insights` run once". The skill itself was **not** run (it lives in
Google's Android skills repository, which this session may not read). Instead the generated Android app manifest and the
manifests of the linked libraries were read, with the code that starts the location service. **No Gradle build was run
here** (no Android SDK; `dl.google.com` is not reachable). The permission list, though, is one CI already proves:
`pnpm native-guard` (`tools/checks/native-guard.ts`) builds Android's own merged **release** manifest
(`:app:processReleaseMainManifest`) for staging and production and fails on any permission outside the allow-list
(`ALLOWED_PERMISSIONS` in `tools/checks/cleartext-guard.ts`, design 08 §16.2), on cleartext traffic and on a network
security config. The `static` job on `df8d5b7b` logged `native-guard: OK (staging and production native files and merged
release manifests)` at 07:46Z, and again on `a7ed363f` at 12:30Z (run 51584287413), and on `13c856a8` at 13:55Z (run 51598375803). It does not look at services, receivers or `<queries>`: those were read by hand below.

## Method

1. `APP_ENV=production expo prebuild -p android --no-install` in `apps/mobile` (output in the git-ignored `android/`,
   deleted afterwards): the app's own `AndroidManifest.xml`.
2. `expo-modules-autolinking resolve -p android --json` and `apps/mobile/package.json`: the linked Android modules; each
   module's `src/main/AndroidManifest.xml` read for permissions, services, receivers, providers and features. A library's
   AAR (Firebase Messaging, the badge library) has no manifest in `node_modules`: its permissions are taken from ADR 0014
   and design 08 §16.2, and proven by `native-guard`.
3. The code: `features/live/live-task.ts` (service start), `live-readiness.ts` (permission request),
   `lib/push-native.ts` (push registration), `packages/api-client/src/eta-live.ts`.

## The permissions the release app ends with

The allow-list (design 08 §16.2, enforced by `native-guard`) is exactly these nine, plus AndroidX's own signature-level
`<package>.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`:

| Permission                                                | Comes from                                              | Play meaning                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `INTERNET`, `ACCESS_NETWORK_STATE`                        | app, MapLibre, file system; Firebase Messaging          | Normal permissions: nothing to declare                                                                       |
| `WAKE_LOCK`, `com.google.android.c2dm.permission.RECEIVE` | Firebase Messaging (push, in `expo-notifications`' AAR) | Normal permissions: nothing to declare                                                                       |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`          | `expo-location`, MapLibre                               | Runtime location permission, asked **foreground only** (`requestForegroundPermissionsAsync`), never "always" |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`       | `expo-location` plugin (`app.config.ts`)                | The foreground service declaration (below)                                                                   |
| `POST_NOTIFICATIONS`                                      | `expo-notifications`                                    | Android 13+ runtime prompt, asked in context: after the first request or publish (08 §21) and at Start trip  |

Removed on purpose (`blockedPermissions` writes `tools:node="remove"`, so the merged manifest does not carry them):
`ACCESS_BACKGROUND_LOCATION`; `RECEIVE_BOOT_COMPLETED` (from `expo-notifications`: the task manager's persisted job needed
it, and PR 847 patches the module so its job is not persisted, ADR 0030); `READ/WRITE_EXTERNAL_STORAGE`
(`expo-file-system`), `SYSTEM_ALERT_WINDOW`, `VIBRATE`, `USE_BIOMETRIC`, `USE_FINGERPRINT` (`expo-secure-store`),
`ACCESS_WIFI_STATE` (MapLibre), `BIND_GET_INSTALL_REFERRER_SERVICE` (`expo-application`) and the launcher-badge
permissions. Nothing sensitive is left beyond the foreground location: no photos, contacts, microphone, camera, SMS,
calls, accounts or "all files" access.

Also: the app's own manifest has one `<queries>` entry (an `https` VIEW intent, to open links); libraries add a few more
(`expo-file-system`'s OPEN_DOCUMENT_TREE, `expo-web-browser`'s Custom Tabs service, `expo-sharing`'s SEND), and none of
those manifests declares `QUERY_ALL_PACKAGES`. Target SDK 36 (the React Native Gradle default,
`react-native/gradle/libs.versions.toml`; no override in `app.config.ts`); `minSdkVersion` 26; the release manifest sets
`usesCleartextTraffic="false"`. Which API level Play requires at submission was not read here.

Two things that look odd and are not a problem:

- `expo-task-manager` and `expo-notifications` keep their `BOOT_COMPLETED` receivers in the manifest. Without the
  permission Android never delivers that broadcast to the app, so they never run at boot.
- `expo-dev-launcher` and `expo-dev-menu` have `debug` and `disableInRelease` source sets: their activities and the
  multicast permission are in the debug manifest only, not in a release build.

## Foreground service (Play Console: App content, foreground service permissions)

What Play's page asks (stored copy of 20 Dec 2026): declare each service type in the manifest, and give a description,
the user impact if the task is deferred or interrupted, a **video of the steps the user takes to trigger it**, and a use
case from Google's list. For `location`, the page names "ride tracking" under navigation use, and says users are aware if
they start the action themselves or see a notification.

| Item                           | The app                                                                                                                                                                                                                                           | State       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Type in the manifest           | `LocationTaskService` (`expo-location`) has `android:foregroundServiceType="location"`, `exported=false`                                                                                                                                          | Met         |
| Permissions                    | `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION`, plus the runtime fine/coarse location grant                                                                                                                                               | Met         |
| User starts it                 | Only the driver's **Start trip** tap, or « Tap to share it » on the strip that returns after a reopen (design 08 L-2)                                                                                                                             | Met in code |
| In-app disclosure first        | The notice « Share my location » comes before the phone's prompt (PR 855, on `main`; `useTripDayActions.test.tsx`)                                                                                                                                | Met in code |
| User can see it                | `foregroundService` notification (title and body from `live-task.ts`), `killServiceOnDestroy: true`: swiping the app away stops sharing                                                                                                           | Met in code |
| Stops by itself                | At arrival, interruption or the trip's end; no Stop button by design; the job is no longer persisted across a reboot (847)                                                                                                                        | Met in code |
| Description text               | `docs/runbooks/play-foreground-service-declaration.md` (draft, on `main` since PR 782)                                                                                                                                                            | Draft       |
| **User impact if interrupted** | Not in the draft: add one sentence (passengers stop seeing the car; the trip and the booking are unaffected)                                                                                                                                      | **Add**     |
| Use case choice                | Not in the draft: the closest listed choice is the location type's ride-tracking / user-initiated sharing use                                                                                                                                     | **Add**     |
| Video                          | Needs the phone session (B53); the draft says so. Nothing was seen on a device for this check                                                                                                                                                     | Open        |
| Cadence                        | The location request is every 10 s at most (`live-task.ts`); the send throttle is a 5 s gap, 20 m of movement and a 30 s heartbeat (`live-position.ts`). The draft says "about every 5 to 30 seconds": say "about every 10 to 30 seconds" instead | **Align**   |

## Location policy and background location

- No `ACCESS_BACKGROUND_LOCATION`, no OS geofencing API, no `expo-task-manager` job outside the foreground service (08
  L-2; the `native-guard` CI check and the lint rule fail otherwise; "geofence" in the code is the app's own arrival
  detection on foreground fixes). So Play's background-location declaration does not apply. It would be a different,
  much stricter review.
- Prominent disclosure: the in-app notice « Share my location » (design 08 `live.disclosure`) comes **before** the
  phone's permission prompt (PR 855). Never seen on a device.
- The precise-location declaration of design 08 §21 (opens Nov 2026, mandatory from 27 Jan 2027 for the targets it covers)
  was not readable in this session: keep [U] and draft it with the foreground service text.

## Data safety against what the app really does

The draft table is in the G-C record. Checks against the code:

- **Live position, two paths.** (1) Sent off the phone on a private channel to the trip's booked passengers, not stored,
  not logged (design 08 L-3, L-4, L-8). (2) The driver's phone also sends its position, rounded to 5 decimals, to the
  `eta-live` Edge Function to compute the arrival times (`packages/api-client/src/eta-live.ts`). Play's page (stored copy
  of 4 Dec 2026) says data "sent off the device but only processed ephemerally", kept "no longer than necessary to service
  a specific request", **does not have to be disclosed as collected**. The draft discloses the live position as collected and
  ephemeral. Both are allowed; disclosing is the safer reading. Whether each path is "only processed ephemerally" (the
  design says so; not tested here) is the student's call, and it must cover path (2) too.
- **Pickup, departure and home points** are stored (the home point is the owner's alone, `private.home_points`):
  precise location, collected, linked to the member: disclose.
- **Push.** Our own call (`register_push_token`) sends the Expo push token, the platform and the app version. Getting that
  token, `expo-notifications` also posts to Expo's push service the installation id (`deviceId`), the app id, the project
  id and the phone's Firebase (FCM) token. Whether Play counts Expo and Google as service providers rather than "sharing"
  is to confirm on the form's own help text; the labels draft says "device or other IDs". A push also carries a short
  title and, for a trip, its day and time (PR 764), never a name, a place or message text.
- **No** analytics, advertising, crash-reporting or tracking SDK is in `apps/mobile/package.json`; no advertising id; the
  app declares no ads. Device model and OS version are not read: `expo-device` is used only to refuse a push token on a
  simulator (`Device.isDevice`).
- **Encryption in transit:** HTTPS only (`usesCleartextTraffic=false`; `cleartext-guard` and `native-guard`).
- **Account deletion.** Play's page: an app with account creation must offer "an in-app path to delete their app accounts"
  **and** "a web link resource" to request deletion. Neither is usable yet: the server completes a deletion, but the app
  has no screen for it, and the web page is only an unpublished frame (the same gap as Apple 5.1.1(v); design 08
  §20.11's `/delete-account`). Open, the biggest Play gap.

## Other Play items

| Item                        | What the app does                                                                                                                                                                                                         | State         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| User-generated content      | In-app report and block on a member, from the 1:1 chat, the person card and the driver card (one chat message too, PR 909); chat refuses listed terms (the list ships empty); the help page's contact setting ships empty | Partly        |
| App access (login required) | Production signs in with USJ's Microsoft accounts only, so Play's reviewer needs working credentials (page 9799150 says they must not have expired); needs an account from USJ                                            | Open (USJ)    |
| Privacy policy              | Page 9799150: an active URL (no PDF), linked on the store listing and in the app, specifically covering user privacy. No approved text; draft pages are in `www/`, not seen on a public address                           | Open          |
| Financial features          | `features.wallet` off in store builds, MockWallet only, no card field: declare "no financial features"                                                                                                                    | Met by design |
| Target audience and content | Members confirm they are 18 or older; USJ community only; not for children (draft answers in the G-C record)                                                                                                              | Draft answers |
| Ads / in-app purchases      | None                                                                                                                                                                                                                      | Met           |
| Target API level            | 36 by reading; the level Play requires at submission was not read here                                                                                                                                                    | [U]           |

## Sources and dates (stored copies read Thu 24 Dec 2026)

| Page                                                                                                                             | Copy dated         |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Play Console help, "Understanding foreground service and full-screen intent requirements" (answer 13392821)                      | 20 Dec 2026 04:06Z |
| Google Play Help, the Data safety section (answer 11416267, the page for app users; it states the ephemeral and deletion rules)  | 4 Dec 2026 20:55Z  |
| Play Console help, "Understanding location in the background permissions" (answer 9799150: reviewer credentials, privacy policy) | 19 Dec 2026 23:37Z |

Read the developer-side pages of the Data safety form again before the student fills it.

## What still needs a person or a device

1. The Play Console's own checks after the first upload (services and receivers, which `native-guard` does not read).
2. The video of Start trip, the notification and Arrived (the demo run).
3. The student: approve the Data safety answers (the ephemeral live position, both paths), the foreground service text,
   the privacy policy URL, and ask USJ for the reviewer account.
