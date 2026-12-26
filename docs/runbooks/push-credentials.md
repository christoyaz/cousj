# Runbook: push credentials for the staging build (B13c)

- **Purpose:** put the Firebase file, the FCM key and the two Expo tokens where the staging and development builds and the
  host read them, so a phone gets a push from staging.
- **Trigger:** once, in the Fri 18 Dec 2026 sitting, before the first staging build; again when a key or token is
  rotated (RB-03) or an Android app is added.
- **Who:** the student. Claude never opens a `google-services.json` or a Firebase key, never sees a token, and never
  types one (CLAUDE.md hard rules). Names only here: no value belongs in this file or in git.
- **Sources:** design 01 §10.3 (accounts and credentials per environment), 05 §18 (profiles); `apps/mobile/eas.json`;
  `apps/mobile/app.config.ts` (reads `GOOGLE_SERVICES_JSON`); Expo's pages on
  [`eas.json`](https://docs.expo.dev/eas/json/) and
  [EAS environment variables](https://docs.expo.dev/eas/environment-variables/), read Thu 17 Dec 2026.

## Which EAS environment a profile reads

Every profile of `eas.json` names its environment with `"environment"` (a test, `src/lib/eas-profiles.test.ts`, keeps
that so). EAS then takes the project's variables of that environment only:

| `eas build --profile` | EAS environment | App id              |
| --------------------- | --------------- | ------------------- |
| `development`         | `development`   | `app.cousj.dev`     |
| `staging`             | `preview`       | `app.cousj.staging` |
| `e2e`                 | `preview`       | `app.cousj.dev`     |
| `production`          | `production`    | USJ's own account   |

`production` is USJ's to build (01 §7.3): nothing of ours is put in that environment.

## Steps

1. **Firebase.** In project `cousj-nonprod`, check that both Android apps exist (`app.cousj.dev`,
   `app.cousj.staging`), then download `google-services.json` after both exist, so the one file lists both.
2. **The FCM V1 key, per Android app.** Make the service-account key of `cousj-nonprod`. In Expo, org `cousj`, project
   `@cousj/cousj`, **Credentials**, Android: upload it for `app.cousj.dev` and for `app.cousj.staging`. Then delete
   the key file from the PC.
3. **Expo environment variables** (project, **Environment variables**). Add each to the environments named:

   | Variable                               | Type       | `development` | `preview` |
   | -------------------------------------- | ---------- | :-----------: | :-------: |
   | `GOOGLE_SERVICES_JSON`                 | file       |      yes      |    yes    |
   | `EXPO_PUBLIC_SUPABASE_URL`             | plain text |      \*       |    yes    |
   | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | plain text |      \*       |    yes    |
   | `EXPO_PUBLIC_IDP_END_SESSION_URL`      | plain text |      \*       |    yes    |
   | `EXPO_PUBLIC_AUTHORS` (optional)       | plain text |   optional    | optional  |
   - The `EXPO_PUBLIC_*` values are public by design (they are inlined into the app, 01 §6.2); the publishable key is the
     host's `SUPABASE_PUBLISHABLE_KEY`, never `SUPABASE_SECRET_KEY`.
   - \* A `development` build made on EAS has no LAN stack to point at: its three values are the student's choice (the
     staging ones, or a build on the PC with its own `.env`). A development build made on the PC keeps reading the
     file variable's path from the shell (`GOOGLE_SERVICES_JSON=<path outside the repository>`).
   - There is no `EXPO_PUBLIC_GLITCHTIP_DSN`: the project runs no error-tracking server (15 Dec 2026).

4. **The two tokens are different.**
   - `EXPO_TOKEN`: a secret of the GitHub **environment `eas-build`** (required reviewer: you; branch `main` only), for
     the Android builds started from Actions (`eas-android-build.yml`). Never a repository secret. Make the environment
     and its two rules first, then add the secret. Use a token of an Expo robot user with the lowest role that can
     build. Before the first run: both keystores exist (`eas-keystores.md`), and in the Expo project's settings
     **Unauthenticated access to internal builds** is off, or anyone with a build's address can install it.
   - `EXPO_ACCESS_TOKEN`: the host's `/opt/cousj/.env`, for push sends (`notify-dispatch`); enhanced push security is on,
     so a send without it is refused. Make a separate Expo token for each, so one can be revoked alone.
5. **The host's push URL** (`/opt/cousj/.env`): `EXPO_PUSH_URL=https://exp.host/--/api/v2` (not secret).

## Verification

- `eas build --profile staging --platform android` (from `apps/mobile`, by the student) finishes; the build log's
  environment line names `preview`. UNVERIFIED until that run.
- On the phone with the staging build: sign in as a persona, allow notifications, and check one row in
  `public.push_tokens` for that member (platform `android`). The lock-screen clip and the p95 count are B13c's Done-when (3) and (4), taken in the phone session.

## Rollback

Delete the variable or the credential in Expo; the next build then has no push (`lib/push.ts` answers `no_token`).
A leaked key or token: revoke it where it was made (Firebase or Expo) and follow RB-03.
