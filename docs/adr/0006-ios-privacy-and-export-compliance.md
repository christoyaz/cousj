# ADR 0006: the iOS privacy manifest and export compliance (B04c)

- **Status:** accepted, Sun 18 Oct 2026 (Claude, the recommended options under the student's standing goal)
- **Step:** B04c
- **Design:** 05 §1.3, §18.2, D6; research 13 (item 5 of the B04 card); index S0-158

## Context

Apple asks two things of every iOS build. The first is a privacy manifest that gives a reason for each
"required reason" API the code calls and lists the data the app collects. The second is an export-compliance
answer about encryption. 05 §18.2 asks for both in `app.config.ts`, with the encryption answer in an ADR. The
sources below were read on Sun 18 Oct 2026: each package's `PrivacyInfo.xcprivacy` in `node_modules`, Apple's
privacy-manifest and encryption pages, Expo's "Apple privacy" guide, 15 CFR (eCFR, current to 15 Oct 2026)
and 86 FR 16482.

## Decision

**Privacy manifest (`ios.privacyManifests`).**

- The linked packages ship 10 manifests. Their union of reasons is:
  - FileTimestamp C617.1, 0A2A.1, 3B52.1 (expo-application, expo-file-system, React Native);
  - UserDefaults CA92.1 (expo-constants, expo-system-ui, React Native);
  - SystemBootTime 35F9.1 (React Native's timing, boost);
  - DiskSpace E174.1, 85F4.1 (expo-file-system).
- Expo's pods link statically, and Apple does not read the manifests of statically linked pods (Expo's guide;
  Apple's "a static library doesn't support resources such as the privacy manifest"). React Native 0.86's
  prebuilt core ships no manifest at all. So the app declares the union itself.
- `NSPrivacyTracking` is false, with no tracking domains.
- `NSPrivacyCollectedDataTypes` is empty: this build collects nothing. Each data type is added in the PR of the
  feature that collects it, with Apple's exact key. A data type that lands that way, as research 13 lists it:
  - Name, EmailAddress and UserID with sign-in (B08/B09);
  - PreciseLocation with the pins (B27/B28; the live location relays under the same row);
  - EmailsOrTextMessages with chat (B35);
  - OtherUserContent with reports and ratings;
  - CrashData and OtherDiagnosticData with GlitchTip;
  - DeviceID with push;
  - OtherDataTypes, OtherUsageData, PhotosorVideos (X1), SearchHistory (X7), and OtherFinancialInfo with
    PurchaseHistory (X6, only if a store build turns the wallet on).
  - All are linked to the member, not tracking, with the AppFunctionality purpose.
- MapLibre (a dynamic framework, read by Apple) and Sentry (static) add no reason beyond the union. Re-check
  each library's manifest when it is installed: expo-image (SDWebImage), async-storage, expo-location,
  -notifications, -localization and -secure-store.
- `tools/checks/native-guard.ts` reads the generated `PrivacyInfo.xcprivacy` on Linux CI, where Expo
  generates the iOS project.

**Export compliance (`ios.config.usesNonExemptEncryption: false`).**

- Today the app's encryption is the operating system's: HTTPS and WSS through the system's TLS, the Keychain,
  ASWebAuthenticationSession, and SHA-256 for PKCE. App Store Connect's table needs no documentation for
  encryption that comes only from Apple's operating system.
- **For LargeSecureStore (05 D6, §1.3), use `expo-crypto`'s AES (Apple's CryptoKit, AES-GCM on iOS) instead
  of `aes-js` and `react-native-get-random-values`.** Encryption then stays the operating system's in every
  storefront, the stored session is authenticated (aes-js's CTR mode is not), and two dependencies go away.
  05 §1.3 and D6 are amended (S0-158); the step that builds LargeSecureStore follows this.
- If `aes-js` were kept, `false` would hold only while France is excluded. A standard algorithm that is not
  the operating system's needs a French encryption declaration for the French storefront. Under the EAR the
  app would self-classify as 5D992.c (mass market, § 740.17(b)(1)). Since 86 FR 16482 (2021), no
  self-classification report is due for an app like this (§ 740.17(e)(3)).
- Lebanon is not embargoed and needs no licence for 5D992.c (the Commerce Country Chart; Part 746).
- **At submission** (USJ's Apple account, 01 §17.2): with the key set to `false`, App Store Connect asks
  nothing. Set the availability to Lebanon. A PR that adds any encryption library re-opens this ADR.

**Added Wed 23 Dec 2026 (B48 store check).** The manifest had stayed at the device id while the app collected
more. It now declares Name, EmailAddress, UserID, DeviceID, PreciseLocation, EmailsOrTextMessages,
OtherUserContent and OtherDataTypes. `tools/checks/ios-data-types.ts` ties each to columns of the data inventory,
and its test fails on a new member or identity-provider column that is not placed. No crash or usage data: the app
ships no error tracking or analytics. A location point worked out by the server (not given by a member) is listed
by hand, so the test does not find a new one.

## Consequences

- `expo prebuild -p ios` writes `PrivacyInfo.xcprivacy` from this configuration, so the generated project and
  the final build carry the same reasons.
- Every feature PR that collects data adds its row to `NSPrivacyCollectedDataTypes` as well as to
  `docs/data-inventory.yaml`.
