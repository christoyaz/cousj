# Runbook: EAS Android keystores for the dev and staging apps (B13c)

- **Purpose:** give each of our two Android app ids its own signing keystore, kept on Expo's servers, before the first
  EAS build. One interactive run per app id; EAS then signs every later build of that id with the same keystore.
- **Trigger:** once, in the Fri 18 Dec 2026 sitting, before the first `eas build` (see `push-credentials.md`); never
  again unless an app id is added. Do not repeat it for an id that already has a keystore (see the warning below).
- **Who:** the student. Claude never signs in to Expo, never runs `eas`, and never sees a keystore or a password
  (CLAUDE.md hard rules). The keystore passwords are random and stay on Expo's servers; nothing in this runbook goes
  into git.
- **Sources:** Expo's pages on [app credentials](https://docs.expo.dev/app-signing/app-credentials/) and
  [managed credentials](https://docs.expo.dev/app-signing/managed-credentials/), read Thu 17 Dec 2026. Neither page lists
  the prompts, so the wording below was read from the source of the pinned `eas-cli` 28.2.0 (npm package, Thu 17 Dec
  2026). `apps/mobile/eas.json`, `apps/mobile/app.config.ts` and `docs/design/05` §18 for the profiles and ids.

## Which profile, which app id, which keystore

`eas credentials` asks for a build profile, reads that profile's `env` (the profile sets `APP_ENV`) and so finds the
app id from `app.config.ts`:

| Profile       | App id              | Keystore                                      |
| ------------- | ------------------- | --------------------------------------------- |
| `development` | `app.cousj.dev`     | run 1 below                                   |
| `e2e`         | `app.cousj.dev`     | the same keystore as `development` (same id)  |
| `staging`     | `app.cousj.staging` | run 2 below                                   |
| `production`  | `lb.edu.usj.cousj`  | never: USJ's id, built only in USJ's accounts |

Never pick `production` in any prompt, and never create anything for `lb.edu.usj.cousj` (01 §7.3).

## The tool: a pinned `eas-cli`, run with `npx`

`eas-cli` is not a dependency of the app or its workspace (only the build workflow has a lockfile for it,
`tools/ci/eas-cli`). Run it from `apps/mobile` with
the exact version:

- **Version `28.2.0`**, published Sat 5 Dec 2026 (11 days old on 17 Dec, so inside the 7-day release-age rule of
  `pnpm-workspace.yaml`). Do not use `latest`: `28.3.0` (11 Dec) and later were still under 7 days old on the day of
  the sitting. Requires Node 20.18.3 or later on 20.x, or Node 22 and later (the student's PC has Node 24).
- **Download size:** about 190 MB into npm's cache (525 packages, about 170 MB unpacked), measured on 17 Dec 2026 with
  a clean install of `28.2.0`; under the 500 MB limit that needs a question first. It is downloaded once; the second
  run reuses it. The student's PC is shared: delete it afterwards with `npm cache clean --force` if disk is short.
- **Check what npm serves** before the first run: `npm view eas-cli@28.2.0 dist.integrity` must print
  `sha512-kIee7JFvGiYG1jy2NIg82RR/L/1+4iK/PhOqbHbGYqS7nU7loxEh1H975zrY/i4/XgM+aJdHIjYEAFWiJUtXNQ==`.
- **Never** run `eas update` or `eas submit` (no over-the-air updates, no store submission: CLAUDE.md). This runbook
  uses only `eas-cli`'s `login` and `credentials` commands.

## Steps

0. **Before the first run.** `pnpm install` has been run at the repository root (`app.config.ts` imports `zod`), and
   the working directory is `apps/mobile`. Sign in once, typing the password yourself: `npx --yes eas-cli@28.2.0 login`.
   The account must be a member of the Expo organisation `cousj` (project `@cousj/cousj`). Claude does not see this.

   **Set `APP_ENV` in the same terminal before every `eas credentials` run**, to the value of the profile you are about
   to pick: `apps/mobile/app.config.ts` refuses to load without it. In PowerShell: `$env:APP_ENV = 'development'` (run 1),
   then `$env:APP_ENV = 'staging'` (run 2). In Git Bash: `export APP_ENV=development`, then `export APP_ENV=staging`.
   Set it again for the Verification runs below, to match the profile picked there.

1. **Run 1: `app.cousj.dev`.** From `apps/mobile`:

   ```
   npx --yes eas-cli@28.2.0 credentials --platform android
   ```

   Answer the prompts in this order:
   1. `Which build profile do you want to configure?` Choose **`development`**.
   2. The tool prints a block with the project and the Application Identifier. **Read it: the identifier must be
      `app.cousj.dev`.** It must also say `No credentials set up yet!`. If it lists a keystore instead, stop here: the
      id already has one, and replacing it would stop already-installed builds from updating. Choose `Exit`.
   3. `What do you want to do?` Choose **`Keystore: Manage everything needed to build your project`**.
   4. `What do you want to do?` Choose **`Set up a new keystore`**.
   5. `Assign a name to your build credentials:` Type **`cousj-dev`** and press Enter.
   6. `Generate a new Android Keystore?` Press Enter for **Yes** (the default). Answering No asks for a keystore file
      and passwords: do not.
   7. The tool ends with `Created keystore` and `Created Android build credentials cousj-dev`, then
      `Press any key to continue...`: press a key. Choose `Go back`, then `Exit`.

   Where `keytool` (a JDK) is on the PC's path, the tool makes the keystore there (a temporary file in the tool's
   temp folder, deleted at once) and uploads it; otherwise Expo's servers make it. Either way it ends up stored on Expo,
   with random passwords, and no keystore file is kept on the PC.

2. **Run 2: `app.cousj.staging`.** The same command, then:
   1. `Which build profile do you want to configure?` Choose **`staging`**.
   2. Check that the Application Identifier is **`app.cousj.staging`** and that it says `No credentials set up yet!`.
   3. `Keystore: Manage everything needed to build your project`, then `Set up a new keystore`.
   4. Name: **`cousj-staging`**. `Generate a new Android Keystore?`: Enter (Yes).
   5. Press a key at `Press any key to continue...`, then `Go back`, then `Exit`.
3. **Optional, same sitting:** the same tool holds the FCM V1 key for push, once per app id. In each run, `What do you want to do?` →
   `Google Service Account` → `Manage your Google Service Account Key for Push Notifications (FCM V1)` →
   `Set up a Google Service Account Key for Push Notifications (FCM V1)` (in the second run it can use `Select an existing
Google Service Account Key for Push Notifications (FCM V1)`). That is step 2 of `push-credentials.md`, which
   owns it: the Expo website's Credentials page is the other way to reach the same place.

## Verification

- Run `npx --yes eas-cli@28.2.0 credentials --platform android` again, pick `development`, and read the block: it now
  shows `app.cousj.dev` with the keystore `cousj-dev` as default (and the same for `staging`; after a redo, the new name). Choose `Exit` straight
  away.
- In the Expo website, project `@cousj/cousj`, **Credentials**, Android: two application identifiers, each with one
  keystore. UNVERIFIED until seen: the website's wording is not in a dated Expo page.
- The first `eas build --profile staging --platform android` then prints `Using Keystore from configuration:
cousj-staging (default)` and does not ask to generate one. UNVERIFIED until that build runs.

## What to keep, what to throw away

- **No backup is needed.** The two apps are internal builds (`distribution: internal`), never on Google Play. If a
  keystore were lost, the only cost is that testers uninstall the app and install the new build once.
- Do not use `Download existing keystore` unless you decide you want a copy: it writes a `.jks` file into the folder
  the command runs in (`apps/mobile`, inside the repository, named `@cousj__cousj.jks`). Its question `Do you want to
display the sensitive information of the Android Keystore?` defaults to **Yes**: answer No, or the passwords are
  printed. `*.jks` and `*.keystore` are in `.gitignore`, but a keystore must still never be committed, pasted in a
  chat or kept in a shared folder. If you do download one, move it to the password manager and delete the file.
- The `production` keystore is USJ's, made and held in USJ's own Expo and Google Play accounts (01 §7.3), not by us.

## Rollback

Nothing is built or published by these runs, so there is normally nothing to undo. If a run went wrong for an id that
has no builds yet, prefer the Expo website: project `@cousj/cousj`, **Credentials**, Android, the application id, and
remove the keystore or the whole credentials entry there (UNVERIFIED until seen).

The CLI's `Delete your keystore` also works, but know what it does first. It warns that the delete is permanent and
asks `Permanently delete the Android Keystore?` (default No: Enter cancels). On Yes it **writes a `.bak.jks` backup of the
keystore into the current folder (`apps/mobile`, inside the repository) and prints its passwords**, then deletes the
keystore on Expo. Do it with no screen share or recording, move the `.bak.jks` to the password manager or delete it, and
never commit it. It leaves the empty build-credentials entry (`cousj-dev` or `cousj-staging`) behind.

To redo after a delete: the next run shows that entry, not `No credentials set up yet!`, so sub-step 2 of each run
("stop") does not apply to this case. Choose `Set up a new keystore`, give a new name, and answer **Yes** to `Do you want to set this as
your default build credentials?` (its default is No; with No the empty entry stays the default, and the next `eas build` makes a
different keystore for it, leaving this one unused). If there are two or more entries, the delete and download menus also ask `Select build credentials`.
Never delete or replace the keystore of an id that already has installed builds.
