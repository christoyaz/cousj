# 08 · Mobile builds and store publication

> Sources: design 08 §21 (store policies), §20.11 (account deletion); design 01 §7.3, §10, §16; design 05 §18; 09 §6.3; `apps/mobile/eas.json`, `apps/mobile/app.config.ts`; the runbooks `docs/runbooks/eas-keystores.md` and `docs/runbooks/push-credentials.md`. Written at: B52 (core draft), B108 (final: the builds without EAS or Codemagic, the push switch, and what App Store Connect asks, from research 13). Updated Fri 1 Jan 2027 against `main`.

**Draft status.** This chapter says what the repository builds today (the EAS profiles of the development and staging apps) and, apart, what STI does to publish `lb.edu.usj.cousj` under USJ's own store accounts. No store build, no store submission and no iOS device build has been made by the project, so every store step below is **by design** and carries no run. A line marked UNVERIFIED has no real run behind it. The store forms are drafted, and none has been submitted: the Data safety answers, the precise-location declaration, the App Store texts and the privacy labels are in [SD Annex F](../sd/annex-f-store-compliance.md), and the foreground-service declaration is in [its runbook](../runbooks/play-foreground-service-declaration.md). Two App Store Connect questions are drafted in [the G-C record](../gates/G-C.md): the age rating (the questionnaire is filled in at submission) and export compliance (`usesNonExemptEncryption: false`, ADR 0006; the student confirms the exemption covers the app's own encryption of the stored session).

## The apps and who builds them

| App               | Identifier (Android package, iOS bundle)                  | Scheme          | Built by                                                    | Installed by                         |
| ----------------- | --------------------------------------------------------- | --------------- | ----------------------------------------------------------- | ------------------------------------ |
| CoUSJ Dev         | `app.cousj.dev`                                           | `cousj-dev`     | the student, on the PC or on EAS                            | a USB cable or a link (testers only) |
| CoUSJ Staging     | `app.cousj.staging`                                       | `cousj-staging` | the student, on EAS                                         | an internal APK link (testers, jury) |
| CoUSJ (the store) | `lb.edu.usj.cousj`, **reserved for USJ's store accounts** | `cousj`         | **STI only**, in USJ's Expo, Google Play and Apple accounts | Google Play and the App Store        |

The three have different identifiers, so all three can sit side by side on one phone (design 01 §7.3). The `e2e` profile builds a fourth display name, "CoUSJ E2E", with the development identifier; it is for the test flows only. **The project never builds `lb.edu.usj.cousj` and never creates a keystore, a store listing or a push credential for it** (design 01 §7.3; the hard rule of the repository). Everything under "Publishing under USJ's accounts" below is therefore STI's work, from this chapter and from the source in the repository.

## The build profiles

`apps/mobile/eas.json` has four profiles. The profile name sets `APP_ENV`, and `app.config.ts` takes the identifier, the display name, the scheme and the icon from it. A test (`src/lib/eas-profiles.test.ts`) keeps each profile's EAS environment named.

| Profile       | App id              | EAS environment | Output                                    | Backend                                             | Used for                                   |
| ------------- | ------------------- | --------------- | ----------------------------------------- | --------------------------------------------------- | ------------------------------------------ |
| `development` | `app.cousj.dev`     | `development`   | a development client (internal)           | the local stack, or staging for a build made on EAS | daily work                                 |
| `e2e`         | `app.cousj.dev`     | `preview`       | an APK; an iOS simulator build            | staging or the CI stack                             | the Maestro flows                          |
| `staging`     | `app.cousj.staging` | `preview`       | an internal APK                           | staging                                             | the borrowed phone, the demo, testers      |
| `production`  | `lb.edu.usj.cousj`  | `production`    | not set in `eas.json` (the store default) | USJ's production stack                              | USJ's stores, built only in USJ's accounts |

The Maestro flows run on an Android emulator in the workflow `android-e2e` (Actions, Run workflow), in two parts side by side, each against its own local stack with the demo data and a development build, so it needs no secret. The nightly run on `main` calls it only while the repository variable `ANDROID_NIGHTLY` is `on`; it is not part of the pull request checks.

Facts that hold for every profile (`app.config.ts`, design 05 §18):

- **No over-the-air updates** (`updates.enabled` is false, and the project never runs `eas update`). A new version is a new store release. The public setting `app.min_version` is the lever: below it, the app shows an update screen (design 01 §16, 09 §6.4).
- **Foreground location only.** The Android manifest blocks `ACCESS_BACKGROUND_LOCATION`, and a CI guard (`native-guard`) fails if the generated manifest or `Info.plist` asks for background location or geofencing (design 08 L-2). Do not add either when building for the stores.
- **Minimum platform:** Android 8.0 (API 26) and iOS 16.4 (`expo-build-properties` in `app.config.ts`).
- **Cleartext HTTP is allowed only in the development build** (the local stack runs over HTTP). Staging and production builds refuse it, and the CI guard `cleartext-guard` keeps that so (design 01 §5.2.4).
- **Public build-time values.** Four `EXPO_PUBLIC_*` variables are inlined into the app: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_IDP_END_SESSION_URL` and `EXPO_PUBLIC_AUTHORS` (the first two are required in every profile, production included, and the URL must be `https` outside development; the last two are optional; a production build refuses `EXPO_PUBLIC_IDP_END_SESSION_URL`; `EXPO_PUBLIC_AUTHORS` is the name or names on About's authors line, hidden without it, and never written in the repository). They are public by design. The publishable key is the host's `SUPABASE_PUBLISHABLE_KEY`; a build never holds `SUPABASE_SECRET_KEY`. Everything else the app needs before sign-in comes from `get_public_config()` at run time.
- **No error-tracking token.** The project runs no error-tracking server, so no `EXPO_PUBLIC_GLITCHTIP_DSN` exists (decision of 15 Dec 2026).

The Android upload key of the project's own apps is kept by the student (design 05 §18.1). **The upload key for `lb.edu.usj.cousj` is a key STI makes and keeps**, in its password manager and its accounts inventory, never in the repository.

## Building the staging app on EAS (what the project does)

This is what the student does for the development and staging apps, once the accounts exist. STI does not need it for production, but it shows the shape of an EAS build.

1. **Credentials first, once per app id.** Each Android app id gets its own signing keystore, kept on Expo's servers, and a Firebase file and an FCM key for push. The two runbooks hold every prompt, in order, and what to do if a run goes wrong:
   - `docs/runbooks/eas-keystores.md`: a pinned `eas-cli` (`28.2.0`, run with `npx` from `apps/mobile`, never `latest`) creates the keystores `cousj-dev` and `cousj-staging`. It never touches `production`. The runbook also says what not to download: a `.jks` file written into the repository folder must never be committed or pasted anywhere.
   - `docs/runbooks/push-credentials.md`: the Firebase project `cousj-nonprod` with its two Android apps, the FCM V1 key uploaded for each, and the Expo variables below.
2. **The EAS variables.** In the Expo project, **Environment variables**, the `preview` environment (used by `staging` and `e2e`) holds `GOOGLE_SERVICES_JSON` (a file variable) and the `EXPO_PUBLIC_*` values; the `development` environment holds `GOOGLE_SERVICES_JSON` and its own. `EXPO_PUBLIC_AUTHORS`, if About is to name the authors, goes in each environment whose builds should show it (visibility plain text). `app.config.ts` reads the Firebase file only in the development and staging profiles; e2e and production never take one.
3. **Two different Expo tokens.** `EXPO_TOKEN` is a secret of the GitHub environment `eas-build`, for the Android builds the workflow `eas-android-build` starts (by hand, after your approval) only in the repository `christoyaz/cousj` and only from `main`. It offers the profiles development, e2e and staging (never production), runs `eas build` with `--non-interactive --freeze-credentials --no-wait`, and hides the build link in the public log (it prints `[see expo.dev]`: open the build on expo.dev); its secrets live in the GitHub environment `eas-build`. `EXPO_ACCESS_TOKEN` goes into the host's environment file, for sending push. Make a separate token for each, so one can be revoked alone. The values are never written in this guide, in an issue or in a chat.
4. **Build.** From `apps/mobile`, with `APP_ENV` set in the same terminal (`app.config.ts` refuses to load without it), `APP_ENV=staging npx --yes eas-cli@28.2.0 build --profile staging --platform android` makes the internal APK (the runbook `docs/runbooks/eas-keystores.md` gives the pinned version and the PowerShell form). The free plan allows about 15 Android and 15 iOS builds a month with a low-priority queue (design 01 §16, verified 27 Sep 2026: check the plan page again before relying on it). The workflow `eas-android-build` submitted a staging build to EAS (run 52362491817, 28 Dec 2026, commit `c988d4b5`); the build's result is on expo.dev and is not recorded here. UNVERIFIED: no finished build is recorded, and the local command above has not been run.
5. **Never** run `eas update` or `eas submit` for this project (no OTA, no submission from the student's account).

## Push notifications, and the switch to direct FCM and APNs

**What is built.** A notification goes: the database event, then the Edge Function `notify-dispatch`, then **Expo's push relay**, then Google's FCM (Android) or Apple's APNs (iOS), then the phone. `notify-dispatch` needs `EXPO_ACCESS_TOKEN` (enhanced push security is on, so a send without it is refused) and `EXPO_PUSH_URL` (a public address, `https://exp.host/--/api/v2`). The text on the lock screen is a generic key ("You have a new message") with only a type, an id and a link in the data: never a name, a place or a message (design 01 §10.1). If push is down or a phone has no token, the in-app inbox still shows everything, so the app works without push (design 01 §14.6; Apple guideline 5.1.2(i), design 08 §21).

**What stays outside the repository.** On a stock phone, push needs Google's FCM and Apple's APNs; there is no open-source substitute. Expo's relay is the one link that can be replaced. Credentials per environment (design 01 §10.3): the development and staging apps use the project's own Firebase project `cousj-nonprod` and Expo account. **Production uses USJ's own Expo organisation, Firebase project and Apple push key, made at adoption.** Nothing student-owned stays in the production path.

**The switch (documented, not built).** The code has a `PushProvider` interface (`packages/push`) with the built `ExpoPushProvider` and a fake one for tests. A `DirectFcmApnsProvider` that sends to FCM (HTTP v1) and APNs (token authentication) without Expo is **not written**: design 01 §10.1 keeps it as a documented path, to be built only if USJ asks. If STI chooses it, the work is:

1. Write the provider against the interface, test it with a fake FCM and APNs server as the Expo one is tested, and add its tests.
2. Change the app to register **native device tokens** instead of Expo push tokens (`getDevicePushTokenAsync`), and change what `push_tokens` stores and `notify-dispatch` reads.
3. Move the keys from EAS credentials to the server's environment file (chapter 03 lists how new names are added and why `env-assemble.sh` refuses an unlisted one), and remove `EXPO_ACCESS_TOKEN` when no sender uses it.
4. Update the third-party list the DPO approved (design 08 §20.6): Expo leaves it, Google and Apple stay.

None of this has been done or run. It is a design, not a procedure that was tested.

## Publishing under USJ's accounts

All of this is STI's and USJ's work. The repository and the student's accounts take no part, and the project never signs in to a USJ account.

### What STI needs first

| Item                               | Why                                                                                                                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A Google Play developer account    | Google Play publication under USJ's name (an organisation account has extra verification steps)                                                                                                                                             |
| An Apple Developer Program team    | TestFlight and the App Store; also the APNs key; the project has no Apple team, so it never made a device build                                                                                                                             |
| An Expo organisation (optional)    | Only if STI builds with EAS. `app.config.ts` names the project id (`EAS_PROJECT_ID`) and the owner `cousj` of the student's Expo organisation: STI replaces both with its own. `eas submit` stays STI's alone. Local builds below need none |
| A Firebase project and an APNs key | Push for production (see above)                                                                                                                                                                                                             |
| The identifier `lb.edu.usj.cousj`  | Unchanged on both stores (the first release fixes it forever on a store listing)                                                                                                                                                            |

### Android without EAS or Codemagic

Android needs no cloud service. From a clean checkout of the release commit, on a machine with Node (`.nvmrc`), pnpm, a JDK and the Android SDK:

1. `pnpm install`, then in `apps/mobile`: `APP_ENV=production npx expo prebuild -p android` (it writes an `android/` folder; it is generated, not committed).
2. Sign with **USJ's upload key**: configure the release signing config of the generated project from environment values or a keystore outside the repository, then `./gradlew bundleRelease` in `android/`. The output is an Android App Bundle (`.aab`).
3. Upload the `.aab` to Google Play Console. With **Play App Signing**, Google holds the final signing key and the key above is only the upload key; a lost upload key can be reset with Google, a lost app-signing key cannot be recovered.

Check, before uploading, the generated manifest: no `ACCESS_BACKGROUND_LOCATION`, and only the permissions the guard lists (`native-guard`, `cleartext-guard`). UNVERIFIED: CI runs `expo prebuild` to check the generated files, but no Android bundle has been built, signed or uploaded by the project.

### iOS without EAS or Codemagic

iOS needs Apple's Xcode on a Mac, whichever service runs it (design 01 §16). On a USJ Mac:

1. The Xcode version pinned in design 01 §16 (26.x, at least 26.4 for this Expo SDK; the version may have moved, so read the section again). Check `xcodebuild -version`.
2. `APP_ENV=production npx expo prebuild -p ios`, open the `ios/` workspace in Xcode, select USJ's Apple team and the bundle `lb.edu.usj.cousj`, and archive.
3. Distribute to App Store Connect, then use TestFlight, then submit for review.

The project's own iOS lane (a Codemagic job that would build a simulator app and record a video, step B06) is **not** a store build: it would use no Apple account and sign nothing for a store (the signed-in run signs ad hoc, for the simulator only). It is merged: `codemagic.yaml` describes the job, and the workflow `ios-sim.yml` starts it when a pull request carries the label `ios-lane` (also by hand, and from the Sunday `weekly` run), with the secret `CODEMAGIC_API_TOKEN` (GitHub environment `ios-lane`) and the repository variable `CODEMAGIC_APP_ID`. In the Codemagic app, the variable group `ios_lane` holds the staging `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (and, optionally, `EXPO_PUBLIC_IDP_END_SESSION_URL`); none of these three is secret, and the group must exist before a run. The signed-in run also reads `MAESTRO_PERSONA_PASSWORD` from it (a member persona, marked secret in Codemagic). The group sets no `EXPO_PUBLIC_AUTHORS`, so a lane build shows no authors line. UNVERIFIED in this chapter: whether it has produced a video, so no iOS behaviour is claimed.

### What each store asks

These come from design 08 §21, which lists the policy behind each row. The right-hand column says what is **designed**; a row marked _not built_ names the step that builds it. STI signs each answer only once the behaviour exists and has been seen on a device.

| Store requirement                                               | Our answer                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in with Apple is not required for institutional sign-in    | Sign-in is only through USJ's account (SSO). Say so in the review notes (Apple 4.8)                                                                                                                                                                                                                                                                                                                                                                      |
| Account deletion inside the app (Apple) and a web link (Google) | By design: Profile, Privacy, Delete my account (design 08 §20.11). The app's screen is built (`/privacy/delete`; no recorded device run). The web page `www.<domain>/delete-account` is written, **not published** (B43)                                                                                                                                                                                                                                 |
| Purpose strings that describe the use                           | `NSLocationWhenInUseUsageDescription` is in `app.config.ts`; the camera string arrives with the photo extra                                                                                                                                                                                                                                                                                                                                              |
| The app must not require location or notifications              | Manual pins and the in-app inbox work with both refused (Apple 5.1.2(i))                                                                                                                                                                                                                                                                                                                                                                                 |
| Location consent before use, no background mode                 | A foreground explainer before the first request; only during a trip the driver started; background location is never declared (design 08 §21; the review notes must cite the simulator video)                                                                                                                                                                                                                                                            |
| Reports and blocking for user-generated content                 | By design: report and block in every ride context, and a contact page with USJ's moderation address (that address is still to be given by USJ). The report sheet and the block sheet call the server from the person card, reports also from a chat, and Profile lists blocked members (`apps/mobile/src/features/safety`). Whether every ride context offers both, and the contact page, are to be checked on a device (Apple 1.2; Google's UGC policy) |
| Google: a foreground service for location, with a declaration   | A declaration with a video, a prominent in-app disclosure and a Data safety entry "precise location, ephemeral, required for drivers during a trip they drive". The declaration draft is a step B48 deliverable; the form is STI's to submit                                                                                                                                                                                                             |
| Google: the precise-location declaration (from 27 Jan 2027)     | Drafted for USJ's first upload; whether it binds an app at this target level is not known (design 08 §21 marks it uncertain)                                                                                                                                                                                                                                                                                                                             |
| Apple: App Privacy labels and the privacy manifest              | `app.config.ts` carries the privacy manifest of the linked packages; the labels list the data of design 08 §20.4 (the data inventory is the source). Draft in B108                                                                                                                                                                                                                                                                                       |
| Google: the Data safety form                                    | Same source, the data inventory. Draft in B108                                                                                                                                                                                                                                                                                                                                                                                                           |

Two things the project **cannot** promise: how a reviewer will read these answers, and the review times. Plan a first review round and a resubmission.

## Releasing a new app version

1. Build from a tagged release commit (design 09 §7.1: the tag is made by a person, never by the project's automation). The app's version is the one `app.config.ts` reads.
2. Build as above, with the build number raised (`appVersionSource` is `remote` for EAS; a local build sets it in the generated project).
3. If the release removes or changes a database function the old app calls, raise `app.min_version` in the same release, and keep the old app working until then (chapter 06b; the `rpc-compat` check it describes is not built yet, so check this by hand).
4. After a store release, check a new install against the production backend before announcing it.

## Checks

- **The identifiers.** An installed app's package or bundle identifier is the one in the table above; a production build with `app.cousj.*` is a mistake.
- **The guards pass** on the commit you build from (`native-guard`, `cleartext-guard`, `tokens:test` in CI).
- **No secret travels with the build.** The app holds only the public `EXPO_PUBLIC_*` values; `SUPABASE_SECRET_KEY` and the push tokens are never set as build variables.
- **Push reaches a real phone.** For the staging app, the workflow `push-test` (Actions, Run workflow, a persona) sends one test push through the whole chain (the workflow `.github/workflows/push-test.yml` and the push-test mode of `deploy.sh`). UNVERIFIED until the student has run it with a phone.

## Rollback

A store release cannot be taken back from the phones that installed it. Stop a bad version by (1) raising `app.min_version` so that old installs show the update screen, (2) halting the staged rollout in Play Console or removing the version from sale in App Store Connect, and (3) shipping a fixed build. EAS internal builds (development and staging) can simply be replaced by a new build; the keystore runbook says what to do before touching a keystore.
