# MobSF static scan of the Android app, Fri 25 Dec 2026 (B50; design 08 §18.1)

## What was scanned

- APK built from `main` at `7a71e8c28`: `APP_ENV=staging` prebuild, then `assembleRelease`, `arm64-v8a` only, on a
  cloud machine. SHA-256 `2e213967b8baa10951d8f93a8ea3b5cd0fca9fd8f36832e4ed2ac76eca4e2860`.
- MobSF 4.7.2, image digest `sha256:03343c048aa9991b264ecb6ebe702ef3fece00f17a080001e4371639947cc1c0`, run locally with no network
  (`docker run --network none`). Nothing was uploaded to any online service, and no key or account was used.
- The PDF report is kept outside the repository; SHA-256 `0603d83f55806ecf4c257e8619890fcf6fb36e8fc12f087282872eb7f676ad75`.

## What this scan does not cover

- It is not the release candidate. It is signed with the Android debug key, not the release key.
- The build had no `EXPO_PUBLIC_*` values and no `google-services.json`, so the server address, the publishable key
  and the Firebase values are not in the file. They were not scanned.
- No iOS build and no run on a device (that is PT-MOB-03 and PT-MOB-04).

Scan the signed release candidate again before rc.1.

## Findings MobSF rates High

| Finding                                                                           | Disposition                                                                      | Proof                                                                                                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signed with a debug certificate                                                   | Not applicable to this local build. Check again on the signed release candidate. | The generated release build type signs with the debug key.                                                                                        |
| Certificate uses SHA1withRSA                                                      | Same debug certificate. Check again on the release candidate.                    | MobSF's certificate section names only that certificate.                                                                                          |
| Remote WebView debugging enabled (`expo/modules/logbox/ExpoLogBoxWebViewWrapper`) | Not reachable in a release build.                                                | `@expo/log-box` `ExpoLogBoxPackage.kt` returns early when `!BuildConfig.DEBUG`; the wrapper is created only through that path's surface delegate. |

MobSF also rates one item High in its separate binary section: `libc++_shared.so` has no stack canary. Accepted: it
is the NDK's prebuilt C++ library, not built by this project.

No unexplained High remains.

## Warnings

| Finding                                                                    | Disposition                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installs on Android 8.0 (`minSdk 26`)                                      | Accepted: the design's supported range. Old devices miss later platform fixes.                                                                                                                                                                                                                                                                    |
| `taskAffinity` set on `BrowserProxyActivity` (`.webContainer`)             | Accepted: `expo-web-browser`'s own value, on an activity that is not exported. Sign-in goes through this activity. The affinity name is the library's, so it is not unique to this app.                                                                                                                                                           |
| Exported `FirebaseInstanceIdReceiver`, guarded by `c2dm.permission.SEND`   | Accepted: the standard Firebase receiver; the permission belongs to Google Play services.                                                                                                                                                                                                                                                         |
| Exported `ProfileInstallReceiver`, guarded by `android.permission.DUMP`    | Accepted: AndroidX's receiver; `DUMP` is held by the system and shell only.                                                                                                                                                                                                                                                                       |
| Possible hard-coded secrets (files and strings)                            | False positive: the files are library classes (navigation, permissions, push, browser, maps); the strings are constants, symbol names from native libraries and asset hashes. A search of the JavaScript bundle for Google API keys, JWTs and Supabase keys found none (one match is the `sb_secret_` prefix check running into the next string). |
| Raw SQL (`AsyncStorage`)                                                   | Accepted: library code; the app builds no SQL from user input.                                                                                                                                                                                                                                                                                    |
| MD5 (`expo-asset`, `expo-file-system`)                                     | Accepted: file checksums, not a security control.                                                                                                                                                                                                                                                                                                 |
| Temporary files (MapLibre)                                                 | Accepted: library map images. The app source calls no static-map or snapshot function.                                                                                                                                                                                                                                                            |
| External storage (MapLibre `FileSource`)                                   | Accepted: the manifest asks for no storage permission.                                                                                                                                                                                                                                                                                            |
| Insecure WebView implementation (`ExpoLogBoxWebViewWrapper`, `DomWebView`) | Accepted: the log box wrapper is not created in a release build (see High), and `DomWebView` serves only Expo's DOM components, which the app does not use.                                                                                                                                                                                       |
| WebView can load file URLs, user URLs (`expo/modules/webview/DomWebView`)  | Accepted: Expo's DOM components; the app has no `'use dom'` file and no WebView (PLATFORM-2).                                                                                                                                                                                                                                                     |
| `eval` or `new Function` in the bundle                                     | Accepted: library code; the app source has neither.                                                                                                                                                                                                                                                                                               |
| Dynamic URL passed to `Linking.openURL`                                    | Accepted: the app's calls open a constant OSM page, a navigation link built from stop positions, a `mailto:` address, the Play Store page, and legal-text links that are https only and confirmed first.                                                                                                                                          |
| Cleartext `http://` URL in the bundle                                      | Accepted: library placeholders (`localhost`, `hostname`). The manifest does not allow cleartext.                                                                                                                                                                                                                                                  |
| Missing `FORTIFY` on some native libraries (binary section)                | Accepted: third-party libraries, built upstream.                                                                                                                                                                                                                                                                                                  |

## Permissions (MobSF hotspot: three critical permissions)

Coarse location, fine location and notifications. All three are asked for by design (08 §16.2): location while the app
is in use, and push notifications. No background-location permission is in the manifest.

## What the scan confirms

`allowBackup` is false, cleartext traffic is not enabled, no exported service or provider and no exported activity besides the launcher's, no tracker
found, no background-location permission. Design 05 expects a mutable `PendingIntent` finding from
`expo-location`; this version of MobSF did not report one.

## One thing to tidy (Low, not from a MobSF warning)

The manifest also registers the `exp+cousj` scheme, a development-client convenience, in the staging release build.
It reaches the same router as `cousj-staging`. Dropping it outside development builds would remove an unused entry.
