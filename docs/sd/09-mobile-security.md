# 09 · Mobile security

> Sources: 08 §24 (chapter 9); 08 §16. Written at: B51 (core), B106 (complete).
> Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

The target is MASVS 2.1, level MAS-L1. **This is not yet verified:** one MobSF static scan has been run, on a debug-signed staging build, and no on-device test (PT-MOB, PT-DL) has been run. The checks below are on source, configuration and unit tests. iOS behaviour is not verified.

## MASVS mapping

| Control            | How it is met on main                                                                                                   | Still owed                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| STORAGE-1          | Session encrypted with AES-256-GCM, key in Keychain or Keystore ([chapter 7](07-communications-storage-and-secrets.md)) | MobSF, device inspection                                                                                                   |
| STORAGE-2          | No `console` calls in app code; push texts are generic; Android backup off                                              | `logcat` and lock-screen checks. No build step strips `console` calls.                                                     |
| CRYPTO-1, 2        | Platform cryptography through `expo-crypto`; no app-held server secret                                                  | A test searches the exported Android bundle for secret shapes (PT-MOB-02, partial)                                         |
| AUTH-1             | Code flow with PKCE (S256) in the system browser; the server decides every permission                                   | PT-AUTH-04 on a device                                                                                                     |
| AUTH-2             | Not used: no local biometric lock                                                                                       | n/a                                                                                                                        |
| AUTH-3             | Recent sign-in required for staff functions (`private.require_staff`)                                                   | The deletion screen asks for a fresh sign-in when the server requires it (component tests)                                 |
| NETWORK-1          | No cleartext in staging and production; no custom trust configuration there                                             | testssl, MobSF                                                                                                             |
| NETWORK-2          | Certificate pinning not done, with reasons ([chapter 7](07-communications-storage-and-secrets.md))                      | n/a                                                                                                                        |
| PLATFORM-1         | Deep links validated ([chapter 8](08-application-security.md))                                                          | Exported components are not checked by a guard; PT-DL-01                                                                   |
| PLATFORM-2         | No WebView                                                                                                              | The Semgrep rule `no-webview` is not written                                                                               |
| PLATFORM-3         | Generic notifications; no phone numbers exist                                                                           | Device check                                                                                                               |
| CODE-1             | Android 8.0 (API 26) and iOS 16.4 minimums (`apps/mobile/app.config.ts`)                                                |                                                                                                                            |
| CODE-2             | `app.min_version`, read at start; below it the app shows "Update required" (`features/boot`)                            | Checked by the app, not refused by the server. Ships as 0.0.0, so it blocks no version until an admin sets it              |
| CODE-3             | osv-scanner and `pnpm audit` in CI ([chapter 14](14-supply-chain-and-sdlc.md))                                          |                                                                                                                            |
| CODE-4             | zod parsing, function checks and constraints                                                                            |                                                                                                                            |
| PRIVACY-1          | Foreground location only, asked in context; a refused permission leaves the map usable                                  | Device "location denied" run (a Maestro flow exists, `e2e/maestro/privacy/location-denied-works.yaml`; no run is recorded) |
| PRIVACY-2          | No tracking or analytics library; iOS manifest declares no tracking                                                     | MobSF tracker section                                                                                                      |
| PRIVACY-3, 4       | Privacy centre, consents, export                                                                                        | Privacy notice, store labels, web deletion page (B43)                                                                      |
| Resilience (MAS-R) | Not targeted: no root or jailbreak detection ([chapter 7](07-communications-storage-and-secrets.md))                    | n/a                                                                                                                        |

## Permissions

The allowed list is in `tools/checks/cleartext-guard.ts` (`ALLOWED_PERMISSIONS`): network, foreground location (fine, coarse), the foreground location service, notifications and what push delivery needs. `app.config.ts` removes the extra permissions that libraries add (storage, overlay, biometrics, Wi-Fi state, boot, badges and others), with the reason beside each. No camera, microphone, contacts, photo-library or background-location permission is requested. On iOS there is one "when in use" location text and no background mode.

Two CI guards enforce this: `cleartext-guard` reads the configuration, and `native-guard` generates the native projects for staging and production, merges the Android manifest with the libraries' own, and fails on anything outside the list.

## The location code-path guard

Three checks keep location in the foreground (08 L-2, PT-LIVE-06):

1. A lint rule bans the background-permission and geofencing calls of `expo-location` (`packages/config/eslint.js`).
2. `native-guard` refuses the background-location permission, an iOS "always" key and any iOS background mode.
3. `app.config.ts` sets the background options of the location plugin to off and removes a background mode another plugin adds.

The live task uses an Android foreground service, started by the driver's tap, with a visible notification ([chapter 10](10-live-location-and-arrival.md)).

## Over-the-air updates

Disabled in every profile (`updates: { enabled: false }`). Code changes reach phones only as a new build. Signed OTA updates are a paid service (08 §16.2).

## Builds and signing

Android builds run in Expo's build service (EAS) with a signing key it manages. A workflow started by hand can start one from `main`, in a protected GitHub environment and never with the production profile (`.github/workflows/eas-android-build.yml`, `tools/ci/eas-build.test.ts`, [ADR 0029](../adr/0029-eas-cli-in-actions.md)); [run 52362491817](https://github.com/christoyaz/cousj/actions/runs/52362491817) (28 Dec 2026) succeeded. The release workflow, with a manual approval and a software bill of materials (`.github/workflows/release.yml`), is built and has never run. The production identifier is reserved for USJ's own store accounts. Screenshots are not blocked, by choice.

## MobSF results

One static scan, Fri 25 Dec 2026, on a staging release APK signed with the debug key; findings and dispositions are in [the record](../../evidence/security/mobsf-android-2026-12-25.md). The release candidate is not scanned. No nightly job.

PT-MOB-02, 04 and 06 are partly covered by automated tests; PT-MOB-01 and 05 are not local.

TODO(docs): the release-candidate scan and the on-device PT-MOB and PT-DL results (B50, B99).
