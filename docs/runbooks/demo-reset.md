# Runbook: reset staging's demo data, `demo-reset.sh` (B23)

- **On staging, set the staff password first** ("The staff password", below). A reset gives the two staff personas
  their roles back, so do not run one there until the host's `demo-reset.sh` is the version that refuses without
  `STAFF_PERSONA_PASSWORD`.
- **Purpose:** put the fictitious demo dataset (design 02 §14: about 40 members, their trips, seats, chats, weekly
  series and reports, dated from that moment) on staging, replacing the members' data that is there. Every demo scene
  starts from it.
- **Trigger:** before a demo or a recorded run (the data ages: Karim's "trip today" leaves a few minutes after the
  reset); after a change to the seed lands and staging has deployed it. Never on production: the script refuses.
- **Who:** the student, over SSH as an administrator, or the nightly's own key (below). Claude never runs it on the
  host.
- **Sources:** design 09 §4.6, §5.7; design 02 §14; `infra/scripts/demo-reset.sh`; `tools/seed/demo-wipe.sql`;
  `tools/seed/seed.ts`.

## What it replaces, and what it keeps

- **Deleted:** every member's data. That is every table of the `public` and `private` schemas except the ones named
  below (accounts' profiles, trips, stops, seats, requests, chats, notifications, reports, disputes, consents, the
  audit log, push tokens, live sessions, series), and the sign-in accounts of `auth` (`auth.users`, identities,
  sessions, refresh tokens). **Anyone who signed in to staging is signed out and their app account is gone.** The
  realm of Keycloak is not touched, so a demo persona signs in again; whether GoTrue then reuses the seeded account
  is design 02 §14.2's open spike S-SEED-1, UNVERIFIED until a first staging sign-in.
- **Kept:** the campuses, the holiday calendar, the settings rows (feature flags, the map URL: whatever an admin set in
  the console), the faculties, the published legal texts, the places, the job log and the route cache.
  A setting's "changed by" pointer at a deleted member is cleared; its value stays.
  One exception among the places: a Zouk Mosbeh row still at its OpenStreetMap node moves back to the demo's point.
- **Saved routes (a `reset` on a host with a routing graph):** after the load, every public place to every campus and
  back is asked from the route server and pinned in the route cache, replacing the last reset's. If that fails the
  script says `the demo data is loaded, but its saved routes could not be made` and ends non-zero: quotes still work,
  from the route server; run the reset again. A `check` makes none.
- **Set by the seed, overwriting what was there:** `profile` (to `demo`) and the demo time windows:
  `trip.publish_min_lead`, `trip.min_lead`, `trip.auto_close_after`, `trip.arrival_reminder_after`,
  `request.expiry_before_departure`, `noshow.absent_after_pickup`, `noshow.driver_report_after_pickup`,
  `contest.window`, `release.t1_window`, `release.t2_window`. A value an admin tuned in the console for one of these is
  lost; write it down first if it matters.
- **Emptied besides the database:** the files of the private `exports` bucket (members' data exports), through the
  Storage API, after the database commit. Any other storage files are not touched.
- **Not touched:** the migrations, Keycloak's database, the Vault, Realtime, the backups, and the jobs inside the
  database (pg_cron keeps running; they act on rows that exist, and the wipe leaves none of a member's).
- **Then loaded:** the demo seed of the checked-out release (`current`), with the identities on this host's realm
  (`KEYCLOAK_ISSUER_URL`), so a persona's first sign-in lands on the seeded account.

The wipe and the load are one transaction: an SQL error in either rolls both back, so staging is never half-done.

**Sign-in and the API stop for the reset.** For a `reset` (not for `check`) the script stops GoTrue (`auth`),
PostgREST (`rest`) and the Edge functions (`functions`) before the transaction and starts them again when it ends,
good or bad, or when the script is interrupted (the start has its own time limit, 300 seconds, and is not stopped by a second Ctrl-C). During that time (about a minute) the app on staging gets errors.
This keeps a request that was already on its way from writing a row for a member the wipe has just deleted (a few
tables keep a member id with no foreign key). If they do not come back, the script says so and ends with an error:
start them with `sudo docker compose --project-name cousj --env-file /opt/cousj/.env -f /opt/cousj/current/infra/compose/docker-compose.yml up -d --wait --no-recreate auth rest functions`, or run a deploy.

## The staff password

The demo data gives two personas a staff role in the console (`joseph.chahine`, admin; `lina.fares`, moderator),
and every persona's password is public in the repository. So on staging these two accounts have a password of the
host's own, `STAFF_PERSONA_PASSWORD` in `/opt/cousj/.env`:

1. `sudo nano /opt/cousj/.env` and add, or fill, the line `STAFF_PERSONA_PASSWORD=` with a password you made for
   this: 16 to 128 characters, letters, digits and `. _ ~ + = -` only. Keep it in the password manager.
2. `sudo /opt/cousj/bin/demo-reset.sh` (or `... staff-password`, which changes the two passwords and nothing else).

While the value is missing, is or holds the public password, or is shorter than 16 characters, `demo-reset.sh`
refuses every mode and changes nothing, so it gives no staff role. A deploy goes on: its preflight warns when the value
is empty, and refuses a value that is public or short.

What the script does with it, on the realm that already exists (the import at start skips it): it disables the two
accounts, restarts Keycloak (a sign-in in progress on staging has to start again; a password-change form opened with
the public password ends), waits until the Keycloak admin answers, sets the password (a second try if the first
fails), removes any other sign-in method in the realm, ends their Keycloak sessions and enables them. If a step fails,
a disabled account stays disabled: the script's last line names the step and why; run it again. The member personas
keep the public password.

- **After the value is first set, run a full `reset`.** `staff-password` changes Keycloak only: a console session
  opened earlier, and an authenticator enrolled for the console (both are the app's, not the realm's), stay until a
  `reset` wipes them. So a full `reset` also means setting up the console's authenticator again.
- **A new host, or a restore onto one,** imports the realm with the public password, and a restored database can hold
  staff roles: run `demo-reset.sh staff-password` before the console is used (`backups.md`).
- **Give no other persona a staff role on staging:** the other personas keep the public password.

## The nightly's key

A second SSH key can run `demo-reset.sh reset` and nothing else (design 09 §5.7). It sits on the `deploy` account,
after the deploy key, with its own forced command and a sudo rule that names `reset` alone. To put its public half on
the host, or to replace it:

```
echo 'ssh-ed25519 AAAA... cousj-reset' | sudo /opt/cousj/bin/demo-reset.sh allow-key
```

It takes one Ed25519 **public** key, never the key another line of `deploy` holds. To take the permission away:
`sudo rm /etc/sudoers.d/cousj-reset`.

### Every night: the `demo-reset` workflow

`.github/workflows/demo-reset.yml` runs the reset at 22:17 UTC (00:17 in Beirut in winter) with that key; GitHub may
start it late. Set it up once:

1. On the PC: `ssh-keygen -t ed25519 -f cousj-reset -C cousj-reset`, with an empty passphrase. It makes `cousj-reset`
   (private) and `cousj-reset.pub` (public).
2. On the host, once a deploy has installed the current `demo-reset.sh`: run `allow-key` with the line of
   `cousj-reset.pub`, as above.
3. In GitHub, Settings, Environments: the environment `staging-e2e` (the log search uses it too: make it if it is
   not there), deployment branches "selected branches", `main`
   only, no required reviewer. Its three secrets: `STAGING_RESET_SSH_KEY` (the whole private file `cousj-reset`),
   `STAGING_HOST` and `STAGING_KNOWN_HOSTS` (the same values as in the `staging` environment, `staging-host.md`
   step 13).
4. Settings, Secrets and variables, Actions, Variables: `STAGING_DEMO_RESET` = `on`.
5. Delete `cousj-reset` and `cousj-reset.pub` from the PC.
6. Actions, demo-reset, "Run workflow", to try it: the run must be green and end with
   `exports bucket emptied (n files)`.

**Pause it the evening before a session:** set `STAGING_DEMO_RESET` to `off`, and back to `on` afterwards. A night's
reset signs everyone out, drops what testers typed and removes the console's authenticators, so the staff accounts
set theirs up again. The uptime probe can report staging down if it looks during the reset.

The run's log is public: it shows only the script's own lines. When it fails, do what its last lines say; where they
name the wipe or the load, `sudo /opt/cousj/bin/demo-reset.sh check` on the host shows why and changes no data. Other details stay off the public log too: run the reset on the host to read them. A run whose connection
dropped (status 255) may have left the two staff accounts closed: run the workflow again.

## Steps

1. Be on the host as an administrator, with a release deployed (`/opt/cousj/current` exists) whose files include
   `tools/seed/demo-wipe.sql`, and the script installed (`ls -l /opt/cousj/bin/demo-reset.sh`): a deploy of a release
   that carries it installs it (`staging-host.md` step 14). If it is not there, the host's own `deploy.sh` is older
   than the allowlist that names it: update the checkout and run the bootstrap script again (that step's last
   paragraph).
2. **Check first.** `sudo /opt/cousj/bin/demo-reset.sh check` does everything the reset does inside the database and
   rolls it back, after running the checks that wait for a commit (the deferred constraint triggers): it proves the
   wipe and the load go through on this host, and changes nothing. It prints
   `the wipe and the load went through and were rolled back; nothing changed`.
3. **Reset.** `sudo /opt/cousj/bin/demo-reset.sh` (the same as `... reset`). It prints `the demo data is loaded`,
   then `exports bucket emptied (n files)`.
4. Sign in as a demo persona (password and list: `infra/keycloak/personas.example.md`) and open Home.

## Before a live demo: what to redo after the reset

The reset deletes every sign-in account, the staff's two-step factor included, so do all of this after it. Run the
reset **10 to 15 minutes before the demo starts**, counted from when you start it: that leaves time for the list.
**Start the demo 10 to 15 minutes after the reset**: earlier or later, DS-07 does not play as written. Karim's trip
today leaves 8 minutes after the reset, so it will have left before DS-07; Start trip is still offered then (PR 756).

1. **Console (Lina Fares):** open the console, sign in as her persona with the staff password, then **set up two-step again**: on "Set up your
   authenticator" scan the new QR code with the authenticator app (delete the old entry first, so the wrong code is
   not typed later) and enter the 6-digit code.
2. **Phone (Maya Khoury):** if the app still shows someone signed in, sign out; then sign in, allow notifications and
   open Home. The phone registers for notifications at that sign-in.
3. **Emulator (Karim Haddad):** the same: sign out if needed, sign in and open Home.

At DS-07, if the car reaches the campus before about 12 minutes after the departure (20 minutes after the reset), the
app says "This is earlier than the trip could arrive. Confirm to record it anyway." and Karim confirms. "Absent" may
already be open by then, the trip having left.

The console warns after 13 idle minutes and signs out at 15, and DS-08 starts about 14 to 19 minutes after the reset:
**click once on the console page just before the demo starts**. If the warning already shows, press its own button to
stay signed in; other clicks do not count then.

Not yet rehearsed on a host or a device.

## Verification

```
sudo docker compose -p cousj exec -T db psql -U supabase_admin -d postgres -Atc \
  "select (select count(*) from auth.users), (select count(*) from public.trips), (select count(*) from public.campuses)"
```

It answers 40 members, 9 campuses and a trip count that depends on the day (about 25 on a plain day: the weekly
series make trips by the same job as production, and the holiday break of 24 Dec to 3 Jan makes few).

## What can go wrong

- `demo-reset runs on staging only`: the host's `APP_ENV` is not `staging`. Nothing was changed. Never edit it to get
  past this on a production host.
- `a deploy is running`: wait for it; the script takes the deploy lock.
- `STAFF_PERSONA_PASSWORD is ...`: see "The staff password". Nothing was changed.
- A staff account refuses the right password: wrong tries, two in quick succession included, lock an account for a minute or
  more, and anyone can try. Wait a few minutes.
- `the staff accounts of Keycloak could not be prepared`: the line above says why. The database was not changed; run
  it again. `the Keycloak admin sign-in failed` means the host's `KC_BOOTSTRAP_ADMIN_PASSWORD` is not the one the
  admin account was made with, or that account is gone: tell the builder, and give no staff role meanwhile.
- `the demo SQL could not be built`: the Node image is missing or cannot be pulled, or the release has no seed. Nothing
  was changed.
- `demo wipe refused: app.env is ...`: the database itself does not say staging (`deploy.sh` sets it on every deploy).
  Nothing was changed; run a deploy.
- `the wipe or the load failed`: psql's own message is above it. If it is an error of SQL, the transaction was rolled
  back and staging is as it was; do not run it again until the cause is fixed. If the message is about Docker or the
  connection instead, the outcome of a `reset` is unknown (psql may have committed): the simplest way out is to run
  the reset again, which is safe to repeat. The Verification query above cannot tell an old reset from a new one on a
  host that already holds demo data. After a failed `check` nothing changed (its SQL never commits): run `check` again.
- `the demo data is loaded, but the exports bucket could not be emptied`: the database part is done and staging has
  the demo data. Run the reset again (it is safe to repeat), or empty the bucket by hand. The services were started.
- `interrupted: the outcome of a reset is unknown`: you pressed Ctrl-C (or the connection dropped) during the reset. The
  services were started again; the database may or may not have the new data. Run the reset again (safe to repeat).
- `... did not come back`: see "Sign-in and the API stop" above. The data itself is as the log says.
- The live-location notice (`legal_documents`) is not in the seed. The migration `20261223137000_b45_demo_legal_texts`
  publishes it, with the charter and the privacy notice, where the database says `app.env` is `staging`; the reset keeps
  the texts and records the demo drivers' consent at the newest notice (`features.live_location` is on since
  `20261222100000_b38a_live_switch_on`). Demo data loaded before the notice was published holds no such consent, so
  publishing (DS-02) asks for it first and live sharing (DS-07) refuses until the reset is run again. A brand-new database has no `app.env` while its first
  migrations run, so it gets no texts and no consent until a later migration publishes them
  (`private.publish_demo_legal_texts()`); T0's past trip day then has no ended live session.

## Rollback

There is none to run: a reset that fails with an error of SQL changes nothing in the database (the exports files are only emptied after the commit). After a reset that went through, the previous data is not kept
by the script; the nightly backup (`cousj-backup`, 00:30 UTC) holds the day before (`backups.md`).

## The DS-07 drive on the emulator

`pnpm demo:drive` plays Karim's trip today, Kaslik exit to CST, into the running Android emulator (`adb emu geo
fix`; `--serial` for another emulator, `--dry-run` to print the fixes). It parks the car at the pickup and waits: on
the emulator, Start trip and board Maya, then, **once the departure time has passed**, press Enter (an arrival before
it is refused, and the detected one is not sent again). It drives for 20 seconds (`--seconds`) and then creeps round
the campus for 90 more, so the app can detect the arrival, which takes 30 to 45 seconds inside the campus circle.
Until about 12 minutes after the departure the app then says "This is earlier than the trip could arrive. Confirm to
record it anyway.": Karim taps to confirm. Later than that, the arrival is recorded by itself (with the `teleport`
flag, a drive this short being faster than any car). Not yet run against an emulator.
