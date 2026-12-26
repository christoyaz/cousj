# 06 · Run the app

> Sources: design 01 §5.2.1 (the toolchain), §5.2.3 (the single-issuer rule) and §5.2.4 (cleartext in the development build); design 05 §18 (the build profiles); the root `package.json` scripts `mobile:dev`, `android:device` and `mobile:bundle`; `tools/expo.ts`; `apps/mobile/app.config.ts`, `eas.json`, `.env.example`, `plugins/with-dev-cleartext.ts`, `src/lib/env.ts`, `src/features/auth/sign-in.ts`; `supabase/config.toml`; `infra/compose/docker-compose.dev.yml`; `docs/devices.md`; DG chapter 08, on `main`, Fri 18 Dec 2026. Written at: B52 (draft), B107 (complete: from `git clone` to the seeded app on the emulator).

**Draft status.** Written from the code, the scripts and the repository's own device notes (`docs/devices.md`). **No build, emulator or device sign-in was run.** On a Linux cloud machine on Wed 23 Dec 2026 only `pnpm mobile:bundle` (passed), the start of `pnpm mobile:dev` (Metro answered) and `pnpm dev:lan` with `idp:test` (section 6.8) were run ([the Linux transcript](transcript-linux-cloud-2026-12-23.md)). Every command is read from a script or a note; a statement that depends on a run says UNVERIFIED, and what the code does not do yet says NOT BUILT. The repository's records show one thing on a device: the development build opening the About stub on the emulators and on one phone (`docs/devices.md`, ADR 0007). They also show fictitious personas signing in on the project's CI emulator (Thu 24 Dec 2026), not on a phone.

**What you can do today, in one paragraph.** You can build the development app (`CoUSJ Dev`), install it on an Android **emulator**, serve its code from your PC, and point it at the local backend of chapter 04. Signing in from the emulator needs three `adb reverse` ports (section 6.5); by the code that should work, and it is UNVERIFIED. A physical phone over Wi-Fi on the local stack is built but **UNVERIFIED on a phone** (section 6.8): set `COUSJ_LAN_IP` to the PC's private address before `pnpm dev:up`, and the sign-in host becomes the PC's LAN name. iOS is not covered: no iOS run is claimed anywhere in this guide.

## 6.1 Before you start

- The backend runs and holds the demo data: chapter 04 (`pnpm dev:up`) and chapter 05 (`pnpm demo:reset --target local`). The seeded trip leaves a few minutes after a reset (chapter 05, section 5.4), so reset right before you look at the app.
- `pnpm install` has run (chapter 02). The app's public values (three names, one optional) are in `apps/mobile/.env` (section 6.3).
- The Android toolchain is installed. `pnpm dev:doctor` does **not** check it (chapter 01). The versions the repository's notes name (`docs/devices.md`, design 01 §5.2.1):

| Tool           | Version                                                                                                    | Note                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| JDK            | 17 (Microsoft OpenJDK 17.0.20 on the author's PC)                                                          | `JAVA_HOME` set                                                                                                 |
| Android SDK    | platform 36, build-tools 36.0.0, NDK 27.1.12297006, CMake 3.22.1                                           | set `ANDROID_HOME` (Windows: `%LOCALAPPDATA%\Android\Sdk`); without it Gradle stops at "SDK location not found" |
| Emulator image | API 34, Google APIs, x86_64 (the daily one); API 36 is the target SDK; the app's `minSdkVersion` is API 26 | design 01 §5.2.1 lists API 26, 34 and 36                                                                        |
| `adb`          | from the SDK's platform-tools                                                                              | must be on the `PATH`                                                                                           |

- **Memory.** The stack needs about 4 GB free, an emulator about 4 GB more (`pnpm mem`, chapter 01; only the stack's figure was measured). The author's PC ran out of memory with a Gradle build, the emulator and the dev server together (`docs/devices.md`): run the build first, close it, then start the emulator and the dev server.
- **Hardware acceleration** for the emulator (Windows: the hypervisor features; Linux: KVM). Not checked by anything in the repository.

## 6.2 Make an emulator

The repository's notes use two emulators, `cousj-api34` (Android 14, Google APIs, x86_64, Pixel 6 profile) and `cousj-api36`. Create one in Android Studio's Device Manager with that image and profile, or from the command line (UNVERIFIED, not run):

```text
sdkmanager "system-images;android-34;google_apis;x86_64"
avdmanager create avd -n cousj-api34 -k "system-images;android-34;google_apis;x86_64" -d pixel_6
emulator -avd cousj-api34
```

Wait for the home screen, then check that `adb devices` lists it as `device`. The emulator has no location until you give it one (the emulator's Extended controls, Location); the app asks for location only when you place a point or drive.

## 6.3 Tell the app where the backend is

Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill in the public values (chapter 03, section 3.4; the logout page address and the authors name are optional). For the emulator:

| Name                                   | Value on the emulator                                                                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`             | `http://127.0.0.1:54321`                                                                                                                                    |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the `sb_publishable_…` key that `pnpm exec supabase status -o env` prints (the name in that output is `PUBLISHABLE_KEY`; take the value without its quotes) |
| `EXPO_PUBLIC_IDP_END_SESSION_URL`      | optional: `http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev/protocol/openid-connect/logout`, so that Sign out also opens Keycloak's logout page            |

Why `127.0.0.1` and not the PC's address: inside the emulator, `127.0.0.1` is the emulator itself, and `adb reverse` (section 6.5) sends that port to the PC. The sign-in then uses the same names the PC does (`*.127.0.0.1.sslip.io`), which is the single-issuer rule with nothing to change. Plain HTTP is accepted only by the **development** build, and its Android network rules allow cleartext only to `sslip.io`, `localhost`, `127.0.0.1` and `10.0.2.2` (`plugins/with-dev-cleartext.ts`; design 01 §5.2.4). A PC's LAN address is refused by the build itself: the author's notes record the "CLEARTEXT communication … not permitted" error for it.

The three values are written into the app's code when the dev server bundles it, in plain text; none is a secret. After you change one, stop the dev server and start it again (UNVERIFIED whether a plain restart picks it up; if it does not, start it with `--clear`). If a value is missing or wrong, the app shows the white splash "We can't reach CoUSJ right now." with no button, and nothing on it names the variable: look at `apps/mobile/.env.example` and the three names above.

## 6.4 Build and install the development app

```text
pnpm android:device
```

This runs the Expo CLI with `APP_ENV=development` (`tools/expo.ts`): it generates the native project in `apps/mobile/android` (a folder git ignores), builds the debug app with Gradle, and installs `CoUSJ Dev` (`app.cousj.dev`) on the running emulator or the connected device. What the repository's notes say about it:

- **The first build is long**: about an hour on the author's PC, because it compiles native code for two processor types; later builds take minutes. It needs the internet for the first Gradle and npm downloads. Nothing in the repository measured it on another machine (UNVERIFIED).
- `apps/mobile/android` is kept between builds. After a staging build it still holds the staging app: **delete the folder** before you build the development app again.
- A Google services file is not needed. Without `GOOGLE_SERVICES_JSON` the build still works and push registration fails quietly (`app.config.ts`), so no push notification arrives on your emulator. The file belongs to the project's Firebase account and is never in the repository.

If more than one device is connected, say which to use (`adb devices`, then close the other).

## 6.5 Start the dev server and connect

The development app has no code of its own: it loads it from Metro on your PC.

```text
pnpm mobile:dev
adb reverse tcp:8081 tcp:8081
adb reverse tcp:54321 tcp:54321
adb reverse tcp:8080 tcp:8080
```

The first command starts Expo's dev server for the development profile with `--dev-client --localhost` and keeps running: leave it in its own terminal. The three `adb reverse` lines send the emulator's own ports to the PC:

| Port  | What the emulator needs it for                                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 8081  | Metro: the app's code. Without it the app shows the dev launcher's error. (`tools/expo.ts` makes Metro listen on IPv4 so this works on Node 24.) |
| 54321 | the API gateway: the app's own calls, and the sign-in's redirect host `api.127.0.0.1.sslip.io:54321`                                             |
| 8080  | Keycloak, the sign-in page: `idp.127.0.0.1.sslip.io:8080`                                                                                        |

`adb reverse` is lost when the emulator or `adb` restarts: run the three lines again. Then open the app in the emulator and, in its launcher, enter the address `http://localhost:8081`, or send the link to it:

```text
adb shell am start -a android.intent.action.VIEW -d "cousj-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
```

(the link form is the one in `docs/devices.md`). The app bundles for the first time, which takes a while (not measured).

## 6.6 Sign in

The app opens on the welcome page: a white page with USJ's logo, "Carpool with the USJ community" and the button **Sign in with your USJ account**. The button opens the system browser, which goes to the local Keycloak, whose realm is `usj-dev` (chapter 05, section 5.2). Sign in as a seeded persona: username `karim.haddad` (the demo's driver, with a trip today) and the password `cousj-demo`, the same for every persona and valid on the local stack only. The browser then returns to the app through `cousj-dev://auth/callback`, which `supabase/config.toml` allows.

The path, as the code builds it: the app asks GoTrue (`http://127.0.0.1:54321`) for the Keycloak login; GoTrue sends the browser to `http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev`; Keycloak sends it back to `http://api.127.0.0.1.sslip.io:54321/auth/v1/callback`; GoTrue sends it on to the app. For the browser, both `sslip.io` names must resolve to `127.0.0.1` (a public DNS service answers that) and the two ports must be reversed (section 6.5). The project's CI emulator has signed personas in (android-e2e run of Thu 24 Dec 2026, [rcm.yaml](../rcm.yaml)); the commands of this chapter were not run as written on a PC (UNVERIFIED). What is proven is the server's half: `pnpm idp:test` signs every persona in through Keycloak and GoTrue from the PC (chapter 04, section 4.4), and chapter 05, section 5.2, records that a seeded account is matched at its first sign-in on the local stack (design 02 §14.2, S-SEED-1); from an emulator or a phone this is UNVERIFIED.

Other personas to try: `maya.khoury` (a passenger with a seat on Karim's trip), `jad.tannous` (a pending request), `yara.rizk` (not onboarded: she starts at the first-run screens). The staff personas are for the console (chapter 07), not for the app.

## 6.7 What works on the local stack, and what does not

- **The map is empty.** The app reads the map's addresses from the public settings. The default of `map.tiles_url` is empty and `pnpm dev:up` starts no tile server, so Home shows "Map unavailable" (`src/map/map-config.ts`; reading the code, not a run). NOT BUILT locally: no command starts a tile server (chapter 04, section 4.3). Choosing `openfreemap` in the settings would use a public host and send your map area to it (design 01 AR-6); this guide does not do it.
- **Times and distances are straight-line estimates** unless you start the optional routing engine (chapter 04).
- **No push.** See section 6.4: no Firebase file, and the local functions have no Expo push address (chapter 03, section 3.6).
- **Your position** comes from the emulator's Extended controls. Sharing a driver's live position is foreground-only by design (08 L-2); it was not run for this guide.
- **No MockWallet** runs locally (chapter 04). Whatever the app shows for the wallet is test mode only.

The first-run, the map, the offer and the request screens are being built in steps; what is on `main` changes from week to week. This chapter does not list screens: run the app to see what the build you made contains, and read the user guide for how each screen is meant to work.

## 6.8 A physical phone over Wi-Fi

A phone on the same Wi-Fi as the PC reaches the PC by its LAN address, so the sign-in host must be `idp.<address>.sslip.io` for GoTrue (inside Docker), Keycloak and the phone's browser alike (design 01 §5.2.3, the single-issuer rule). One setting does that: `COUSJ_LAN_IP`, the PC's private IPv4 address. **Built and proven on a local stack in a cloud machine, not on a phone** (UNVERIFIED on a device): with the address set, the sign-in tests passed through the LAN names (81 of 81 on Wed 23 Dec 2026, with a Docker bridge address standing in for the Wi-Fi one, and the names resolved through a hosts line) when run as `node tools/dev/lan-env.ts pnpm idp:test` in the shell that holds `COUSJ_LAN_IP`; a plain `pnpm idp:test` fails there, since it still expects the default names. An earlier cloud run also saw GoTrue keep the issuer through `pnpm db:reset`.

1. Find the PC's address on the Wi-Fi (Windows: `ipconfig`, the IPv4 line of the Wi-Fi adapter; it looks like `192.168.1.20`). Only a private address is accepted (`10.x.x.x`, `172.16.x.x` to `172.31.x.x`, `192.168.x.x`): GoTrue trusts the issuer it is given, so the script refuses anything else.
2. Stop the stack if it runs (`pnpm dev:down`), set the variable in the same terminal, and start it again. In PowerShell: `$env:COUSJ_LAN_IP = "192.168.1.20"` then `pnpm dev:up`; in Git Bash: `COUSJ_LAN_IP=192.168.1.20 pnpm dev:up`. `pnpm dev:up` ends with a check that GoTrue holds that issuer; if it prints `the literal text env(...)` or `started for another address`, run `pnpm dev:down` and start again. Do not start the stack with a bare `supabase start`, and do not set `KC_HOSTNAME`, `KEYCLOAK_ISSUER_URL` or `GOTRUE_CALLBACK_URL` yourself: `tools/dev/lan-env.ts` sets all three from `COUSJ_LAN_IP` (it overrides the ones in your shell).
3. Run `pnpm dev:lan` in the same terminal. It prints `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_IDP_END_SESSION_URL` for that address: put them, with the publishable key of section 6.3, in `apps/mobile/.env`, and build the development app again (these values are inlined at build time).
4. Let the PC take connections from the Wi-Fi on port 8080 (Keycloak), 54321 (the API gateway) and 8081 (Metro): the Windows firewall may ask, and Docker in WSL2 may publish ports on the PC only (UNVERIFIED; if the phone cannot connect, this is the first suspect). **Do this only on a home or other trusted Wi-Fi.** Anyone on that network can then sign in as any persona (they all share one public dev password), over plain HTTP, and read the local fictitious data; the realm has no admin account. Remove the firewall rule when you are done.
5. Start Metro for the Wi-Fi, not for `localhost`: `node tools/expo.ts development start --dev-client --lan`, and in the app's launcher enter `http://<address>.sslip.io:8081` (for example `http://192.168.1.20.sslip.io:8081`). The development build allows plain HTTP to `sslip.io` names, but not to a bare address (`plugins/with-dev-cleartext.ts`). UNVERIFIED on a phone.
6. The phone resolves `idp.<address>.sslip.io` through the public internet, and a router with DNS-rebinding protection may refuse that answer (chapter 09, section 9.3). The containers do not need it: the compose file gives Keycloak the network alias `idp.<address>.sslip.io`.

To go back to the default, unset the variable and run `pnpm dev:down` and `pnpm dev:up`. Other ways to a phone:

- **A phone on a USB cable** takes the same route as the emulator (sections 6.3 to 6.5): the same `.env` and the same three `adb reverse` lines. Nothing in the repository ran a sign-in this way (UNVERIFIED). The author's phone, an Infinix X6887 running XOS, blocks Wi-Fi for an app installed over USB until the user allows it, and Maestro does not finish its `launch` flow on it (`docs/devices.md`): expect such vendor quirks on other phones too.
- **The staging app** is the way to put CoUSJ on a phone with no cable: an internal APK, `CoUSJ Staging` (`app.cousj.staging`), built by the project on EAS and pointed at the staging host. You do not build it; the project does (DG chapter 08, "Building the staging app on EAS"). UNVERIFIED: no EAS staging build has run yet (a staging app was built once on the author's PC, `docs/devices.md`).

## 6.9 Check that the build is sound without a device

`pnpm mobile:bundle` exports the staging bundle for Android into `node_modules/.cache/mobile-export` (it runs `expo export` with `APP_ENV=staging`). It needs no emulator and no backend; it proves only that the JavaScript compiles and bundles (it passed in the run of Wed 23 Dec 2026, in about 40 s). The app's own tests are part of `pnpm test` (Jest with React Native Testing Library) and need no device either; chapter 08 lists them.

## 6.10 When it does not work

| Symptom                                                         | Likely cause and what to do                                                                                                                                                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gradle stops at "SDK location not found"                        | `ANDROID_HOME` is not set in that shell (`docs/devices.md`).                                                                                                                                                                   |
| The build runs out of memory, or the PC freezes                 | The stack, the emulator, Gradle and Metro together are too much. Stop everything, build alone, then start the emulator and Metro (section 6.1).                                                                                |
| The app builds but is the staging app, or has the wrong name    | `apps/mobile/android` was left from a staging build: delete it and build again (section 6.4).                                                                                                                                  |
| The app cannot load its code                                    | Metro is not running, or `adb reverse tcp:8081 tcp:8081` was lost. Run both again (section 6.5).                                                                                                                               |
| "CLEARTEXT communication … not permitted"                       | You used an address other than `sslip.io` names, `localhost`, `127.0.0.1` or `10.0.2.2` for plain HTTP. Use `http://127.0.0.1:54321` (section 6.3).                                                                            |
| White splash "We can't reach CoUSJ right now." without a button | A build value is missing or malformed (section 6.3). With a "Try again" button instead, the app reached no server: is `pnpm dev:up` running, and is `adb reverse tcp:54321 tcp:54321` set?                                     |
| The sign-in browser shows "site can't be reached"               | The `sslip.io` name does not resolve, or port 8080 or 54321 is not reversed. Chapter 09, section 9.3 explains the name; the router's DNS filter is not solved for an emulator by the hosts-file step, which edits the PC only. |
| Sign-in is refused for everyone after a database reset          | The allow-lists were dropped: run `pnpm dev:up` again (chapter 09, section 9.3).                                                                                                                                               |

## 6.11 Stop and clean up

Stop the dev server with Ctrl+C, undo the port forwards with `adb reverse --remove-all`, and close the emulator. To remove the app, uninstall `app.cousj.dev` from the emulator (and the emulator itself, with its image, in the SDK manager); delete the generated `apps/mobile/android` folder when you no longer need the build (it is git-ignored; chapter 10, section 10.4).
