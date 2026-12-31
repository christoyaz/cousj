# Runbook: set up the staging host (B16a, B16c)

- **Purpose:** turn the bare Ubuntu 24.04 VM of ADR 0017 into the staging host, ready for the first deploy.
- **The host:** the Google Cloud free-trial VM `cousj-staging` (zone `europe-west1-b`, `e2-standard-2`: x86_64,
  2 vCPU and 8 GB, 50 GB disk, Ubuntu 24.04). Its firewall opens inbound 22, 80 and 443 only. It answers at
  `cousj-staging.duckdns.org` (DuckDNS). The trial is free until Sun 28 Feb 2027; do not upgrade it or add billing.
  Staging does not use an Azure or Oracle host.
- **Trigger:** once, before B16c's first deploy; again after a rebuild or a move to another host.
- **Who:** the student, signed in to the VM as the administrator. Claude never signs in to the host, never
  sees a value and never runs these steps (01 §6.4; CLAUDE.md hard rules).
- **Sign-in:** staging signs in through Keycloak (`AUTH_PROVIDER=keycloak`). It has no Microsoft (Entra) test
  directory, no app registration and no test users; the Azure for Students subscription holds backup storage only
  (ADR 0017; the 17 Dec 2026 correction in the decisions log).
- **Sources:** design 01 §5.4.1 to §5.4.5, §6.3, §6.4, §7.1; ADR 0017; `docs/notes/correction-staging-host.md`.

## Steps

1. **Confirm the host.** The student confirms `cousj-staging` (the Google VM) as the host on Fri 18 Dec 2026.
   Check it is running and note its external IP.
2. **Open the VM's shell.** Google Cloud console, Compute Engine, VM instances, `cousj-staging`, then the "SSH"
   button (a browser window; no key needed for this step).
3. **Get the code.** `git clone https://github.com/christoyaz/cousj.git ~/cousj && cd ~/cousj` (the `main` branch).
4. **Make two key pairs on the student's PC.** One for `deploy` (GitHub Actions) and one for `admin` (you):
   in Git Bash or WSL: `ssh-keygen -t ed25519 -N '' -f cousj-deploy -C cousj-deploy` and `ssh-keygen -t ed25519 -f cousj-admin -C cousj-admin`
   (a passphrase for this one). Upload only the two public files, `cousj-deploy.pub` and `cousj-admin.pub`, with the SSH
   window's "Upload file" button. The deploy private file goes into GitHub later (step 13) and is
   then deleted from the PC; never add either key through `gcloud compute ssh` or the instance's SSH-key metadata
   (Google's guest agent would add an unrestricted key and extra groups to `deploy` or `admin`).
5. **Run the bootstrap** (steps 5 to 9 in one run, as root; it can be run again and changes nothing already right):

   ```
   cd ~/cousj && sudo infra/scripts/bootstrap-host.sh --deploy-key-file ~/cousj-deploy.pub --admin-key-file ~/cousj-admin.pub
   ```

   It works on any checkout of `main`. It installs the DuckDNS timer units of `infra/systemd` (the same files `deploy.sh`
   keeps current from the first deploy on, when `bin` becomes a link; running the script again then leaves `bin` and the
   units alone). The script never writes `/opt/cousj/.env` and prints no value. It stops before it changes SSH if `admin` would
   have no key, so always pass `--admin-key-file` (the console's "SSH in browser" keys expire, and the script ignores
   them). **Keep the browser window open** until you have signed in as `admin` from a second terminal
   (`ssh -i cousj-admin admin@<external IP of step 1>`). If you are locked out, use that button's gear menu, "Change Linux username",
   and enter `admin` (never `deploy`), then delete the key it adds. Keep both `.pub` files: a re-run needs them again.
   In order it does: packages (6), users (7), layout and deploy key (9), the DuckDNS timer (12), and SSH last (8).
   **From here on, work as `admin`** (the browser window's own user can no longer sign in): sign in from the PC, then
   `git clone https://github.com/christoyaz/cousj.git ~/cousj && cd ~/cousj` again, since steps 10 to 12 and the
   verification run scripts from a checkout.

6. **Packages** (done by the script). `ca-certificates curl gnupg git python3 postgresql-client fail2ban chrony
unattended-upgrades`, then Docker Engine and the Compose plugin from Docker's own apt repository (its key is accepted
   only with Docker's published fingerprint and as a single key). `docker compose version` must be 2.24.4 or later
   (`include:` with a list of paths, the `!override` and `!reset` tags); the script and `deploy.sh` refuse an older one
   (that floor is UNVERIFIED). It also mounts `/proc` with `hidepid=2` (a line in `/etc/fstab`, applied at once), so
   other accounts cannot read a secret that is briefly on a command line.
7. **Users** (done by the script). `admin` (the `sudo` group, key only, `sudo` without a password since it has none) and
   `deploy` (`adduser --disabled-password --gecos '' deploy`, no privileged group: not `sudo`, not `docker`; the script
   stops if it finds one; Ubuntu's own `users` group, which grants nothing, is accepted). Google's Ubuntu image already has a
   group `admin`, and `adduser` refuses a user whose own group exists, so the script passes `--ingroup admin` then. A group `deploy` that already exists stops the script (remove it by hand with `groupdel deploy`, then run again).
8. **SSH** (done by the script: `/etc/ssh/sshd_config.d/10-cousj.conf`): `PasswordAuthentication no`,
   `KbdInteractiveAuthentication no`, `PermitRootLogin no`, `AllowUsers deploy admin`; tested with `sshd -t` (the old
   settings come back if it fails), then `systemctl reload ssh`. It is the last thing the script does.
9. **The layout and the deploy key** (done by the script). `/opt/cousj/bin`, `/opt/cousj/data` and `/opt/cousj/releases`
   (01 §5.4.2); `deploy.sh`, `dns-update.sh` and `lib/` of the checkout copied into `bin`, root-owned and read-only for
   others. The public part of the deploy key goes on one line of `/home/deploy/.ssh/authorized_keys` (owned by
   `deploy`, mode 0600), its comment dropped:
   `command="sudo -n /opt/cousj/bin/deploy.sh \"$SSH_ORIGINAL_COMMAND\"",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 <public key>`
   and one sudoers file, `/etc/sudoers.d/cousj-deploy` (checked with `visudo -cf`):
   `deploy ALL=(root) NOPASSWD: /opt/cousj/bin/deploy.sh`. The private part goes only into GitHub (step 13), then is deleted from the PC.
   Later, `demo-reset.sh allow-key` may add a second line and `/etc/sudoers.d/cousj-reset` for the nightly's reset
   key (`demo-reset.md`); a re-run of the bootstrap script keeps that line.
10. **The DuckDNS name.** The student makes a new DuckDNS token (the old one was shown once) and points
    `cousj-staging` at the VM's external IP on duckdns.org.
11. **The values.** First `sudo mount -o remount,hidepid=2 /proc` (skip it if the bootstrap script already did):
    while upstream's key scripts run (a few seconds) a secret is on their command line, and this hides other users'
    processes from `/proc` until the next reboot (the VM has one administrator, so it is a second line only; ADR
    0022). Then, from a checkout of the commit, run `sudo infra/scripts/env-assemble.sh` once. It writes
    `/opt/cousj/.env` (root-owned, mode 0600) with every name of `infra/compose/.env.example`: the plain staging
    values of `infra/compose/staging.plain.env`, fresh random secrets, and the Supabase key set (upstream's
    `utils/generate-keys.sh` and `utils/add-new-auth-keys.sh`, run in a scratch folder with the pinned node image and
    no network, then deleted). It prints no value, only
    `filled N names; type these 8 by hand: DUCKDNS_TOKEN EXPO_ACCESS_TOKEN ACME_EMAIL STAFF_PERSONA_PASSWORD
RESTIC_REPOSITORY AZURE_ACCOUNT_NAME AZURE_ACCOUNT_SAS AZURE_ACCOUNT_KEY`. It refuses to overwrite an existing file (`--force` keeps the old one beside the
    new one; new secrets would lock a running database out).
    - Then `sudo nano /opt/cousj/.env` and type the blank names: `DUCKDNS_TOKEN` (the new token of step 10),
      `EXPO_ACCESS_TOKEN` (the push-send token from Expo), `ACME_EMAIL` (the project account address),
      `STAFF_PERSONA_PASSWORD` (your own private password for the two demo staff accounts of the console:
      `demo-reset.md`, "The staff password") and the four
      backup names (`docs/runbooks/backups.md`): `RESTIC_REPOSITORY` (`azure:cousj-backups:/staging`),
      `AZURE_ACCOUNT_NAME`, and one of `AZURE_ACCOUNT_SAS` (a container SAS, preferred) or `AZURE_ACCOUNT_KEY`
      (the fallback; leave the other one blank). `RESTIC_PASSWORD` is already filled: copy it to the password
      manager. No Azure sign-in value is set, and no Google key file is needed for the VM itself.
    - One value per line; a value with spaces goes in single quotes, no comment after a value, no backslash (the
      script already quotes `JWT_KEYS`, `JWT_JWKS` and every plain value that needs it; `preflight.sh` refuses any
      other shape and says which line).
    - Copy every value of the file into the password manager now: nothing else keeps them.
    - `sudo infra/scripts/preflight.sh` must print `preflight: OK` before step 12. To change a plain value later,
      change `infra/compose/staging.plain.env` in a pull request and edit the host's file by hand to match.
12. **The name stays current.** The script installed `cousj-dns-update.timer`: every 5 minutes, as root, it runs
    `dns-update.sh`, which reads the token from `/opt/cousj/.env` itself (no token on any command line). Until that
    file holds `DUCKDNS_TOKEN` the runs fail and are only noise in the journal. Run `sudo infra/scripts/dns-update.sh`
    once by hand after the token is in the file, to see its answer; `journalctl -u cousj-dns-update` shows the last timer
    run.
13. **GitHub (B16b, ADR 0020).** In the repository's `staging` environment, three secrets: `STAGING_SSH_KEY`
    (the private file `cousj-deploy` of step 4, not `cousj-admin`), `STAGING_HOST` (the host's bare name) and `STAGING_KNOWN_HOSTS` (the line
    `ssh-keyscan -t ed25519 <host>` prints, checked against the VM's console). Under the environment's
    deployment branches, choose selected branches and allow `main` only: a workflow edited on another branch
    then never receives these secrets. That rule stays when the required reviewer is removed after B16c.
    Then the repository variable `STAGING_DEPLOY=on` turns the automatic deploys on (B16c).
14. **The host keeps its own scripts current.** After a release's smoke test passes, `deploy.sh` copies the release's
    host scripts (`deploy.sh`, `lib/`, `dns-update.sh`, `backup.sh`, `restore.sh`, `restore-drill.sh`,
    `demo-reset.sh`, and nothing else) into a new folder `/opt/cousj/bin-releases/<sha>` and makes `/opt/cousj/bin` a
    link to it with one rename; the `bin` folder the bootstrap script made (step 5) is kept as `bin-releases/initial`, and the five
    newest folders stay for a rollback. It also installs the systemd units of `infra/systemd` (a `.service` and
    its `.timer`: `cousj-dns-update` every 5 minutes, `cousj-backup` at 00:30 UTC (02:30 in Beirut in winter, 03:30 in summer), `cousj-restore-drill` monthly) into `/etc/systemd/system`,
    reloads systemd and enables the timers; a unit is installed only once its script exists in the release. A
    file outside those lists, a link, a script with a syntax error or a service without its timer refuses the
    deploy before anything changes; a failure after the swap puts the previous scripts and units back, with the
    release. A new copy runs from the _next_ deploy, and the installed copy decides what a release may carry: a new
    script, lib file or unit name goes into the lists of `lib/host-install.sh` in one commit, and the file itself in
    a later one. A commit from before this change (no `lib/host-install.sh`) can no longer be deployed. If a bad
    `deploy.sh` ever blocks every deploy, run `sudo rm /opt/cousj/bin` (it is only a link) and run the bootstrap script (step 5) again from a
    good commit.
    **After a failed first deploy the host still has the old scripts.** The copy in `bin` is replaced only after a
    smoke test passes, so a first deploy that fails (the first one failed on 21 Dec 2026: `realtime.messages` did
    not exist when migration `b12_realtime` ran) leaves the `deploy.sh` the bootstrap script copied, and the next
    deploy runs that old script again. After a fix lands, update the checkout on the host (`cd ~/cousj && git pull`)
    and run the bootstrap script again (step 5): it copies the fixed `deploy.sh` and `lib/` into `bin`, and the
    data of the failed run is kept (the stack is stopped, not removed), so the new run carries on from it. On a fresh
    database `deploy.sh` first starts Realtime alone when `realtime.messages`, `realtime.topic()` or
    `realtime.send(jsonb, text, text, boolean)` is missing, because only Realtime's own migrations create them, and
    waits up to five minutes for all three before it applies ours (`COUSJ_REALTIME_WAIT_SECONDS` is a test and maintenance knob: the deploy key's `sudo` cannot set it, only an administrator can). A database error while it asks stops the deploy with its own message. It
    does the same for Storage when the bucket table a migration writes is not ready for it (`COUSJ_STORAGE_WAIT_SECONDS`), and
    for Auth when its session table is not there for the migrations to delete from (`COUSJ_AUTH_WAIT_SECONDS`).
    It writes the Realtime
    tenant row (private channels only, the limits) after the last start of Realtime, since Realtime seeds that row
    again every time it starts, and installs a trigger (`cousj_tenant_guard` on `_realtime.tenants`) that puts the
    private-only flag and the limits back whenever Realtime seeds the row, so a restart outside a deploy (a crash,
    a reboot) cannot turn private channels off. The smoke test fails if the trigger is missing.
15. **The console is built on the host, by the deploy.** The host has no Node, so after its preflight and before it
    touches the database or the stack, `deploy.sh` copies the release to `/opt/cousj/console-build` and builds the
    console in two `docker run` containers of the node image pinned in the release's `infra/compose/images.lock`
    (ADR 0023): an install (network, the package store `/opt/cousj/cache/pnpm-store`, no dependency script) and a
    build (no network, no store). Each has no host value and no Docker socket, drops every capability, has a
    read-only root, 2.5 GB of memory and swap, Node's heap capped at 1.5 GB and 20 minutes at most; the deploy is
    refused before anything changes when `MemAvailable` is under 2.5 GB (the refusal prints the available and total
    memory and the five largest containers), and a container left by a timeout is removed by name. A release whose
    console inputs are byte for byte those of the live console is not built at all: `/opt/cousj/console-record` holds
    what the live console was built from and its bytes, only `config.js` is written again, and removing that file
    makes the next deploy build. Nothing is uploaded: the deploy key carries a commit name only. The result (a plain folder tree with an
    `index.html`, no link, no setuid bit) waits in `/opt/cousj/console-incoming` and goes live after the smoke test:
    the contents of `/opt/cousj/data/console` (the folder Caddy mounts, never renamed) are saved in
    `/opt/cousj/console-previous`, then replaced. A failed build refuses the deploy with nothing changed; a failed
    copy, or a failure after it, puts the saved contents back and rolls the release back. `ssh deploy@<host>
console-rollback` swaps the live and previous console (again to go forward). The host's `config.js` is kept over
    the build's stub. The smoke test asks `console.<domain>` for its page before the new console goes live, so it
    reads the files of the previous deploy: if it says the console does not answer 200 and the Caddy site did not
    change, those files are the fault. `console-rollback`, then deploy again. The rollback's smoke test
    reads the same files, so the log may end with `restore the dump`: when the only `FAIL` lines are the console's, do
    not restore the database. If `console-rollback` answers `no earlier console to go back to` (the broken console is
    the first one installed), an administrator empties the folder, keeping the folder itself
    (`sudo find /opt/cousj/data/console -mindepth 1 -delete`), and the next deploy prints `SKIP`. A crash between the two renames that end an install can lose the rollback copy (the live
    console is fine); a failed install that could not restore the old console leaves it in
    `/opt/cousj/console-previous.new` for a hand copy, to be done before any further deploy or `console-rollback`.
    The host needs `registry-1.docker.io` (the node image, once) and `registry.npmjs.org` (the packages, by the
    lockfile's hashes) and some 1 GB of disk for the store and the build. The first deploy after a change to this step
    runs the previous `deploy.sh` (step 14); the console is built from the deploy after it.
16. **Map data (B15, RD).** The monthly map files (the tiles archive, glyphs and sprite) reach the host over the deploy
    key, as one tar on standard input, so the host needs no registry, token or download tool. The workflow
    `map-data` (`.github/workflows/map-data.yml`) builds the files on a GitHub runner on the 3rd of each month at
    03:17 UTC (and on **Run workflow** from `main`; first run: once `STAGING_DEPLOY` is `on` and step 14 has deployed
    a commit with `mapdata`) and sends them with `ssh ... "mapdata tiles <yyyymmdd> <sha256 of the tar>" < tiles.tar`.
    Its `build` job runs the repository's tiles tool with no secret; its `send` job holds the `staging` environment
    (the same three secrets as `deploy-staging`), runs no repository code and sends only the tar the build job made,
    after checking its digest. A run that finds a deploy in progress tries again twice (90 seconds apart). The archive's date is the
    date of Geofabrik's extract (published once a day), not of the run: a second run that gets the same extract
    sends other bytes under a date the host already installed and is refused; a run after the next extract works. `deploy.sh` accepts only that
    request and only a tar that holds exactly the files `pnpm tiles:build` writes for that date (the glyph ranges of
    the three fonts, the four sprite files, `lebanon-<date>.pmtiles` as PMTiles version 3; never `sources/`), at most
    256 MiB, with the digest asked for. Anything else is refused before the served folder changes. Caddy serves
    `/opt/cousj/data/tiles/`; this archive, the one the previous run installed and the newest other one stay. The app draws no map until all
    three of these settings are filled in; they are changed in the console, not here, and the run prints them:
    - `map.tiles_url`: `pmtiles://https://tiles.<domain>/lebanon-<date>.pmtiles` (again after each new archive)
    - `map.glyphs_url`: `https://tiles.<domain>/fonts` (once)
    - `map.sprite_url`: `https://tiles.<domain>/sprites/ofm_f384/ofm` (once)

    `map.tiles_source` stays `self`. `/opt/cousj/mapdata.log` lists every run. By hand (an
    administrator on the host, with the tar from `tar -cf tiles.tar -C .tiles lebanon-<date>.pmtiles fonts sprites`):
    `sudo /opt/cousj/bin/deploy.sh "mapdata tiles <date> $(sha256sum tiles.tar | cut -d' ' -f1)" < tiles.tar`.
    The sub-command exists from the first deploy of a commit that has it (step 14).
    The workflow `route-data` builds the routing graph on the 4th of each month, or by hand (Actions → route-data →
    Run workflow). Its summary gives the size on disk and in memory; it sends the graph only while the repository
    variable `ROUTE_DATA_SEND` is `on`. By hand, the graph goes the same way, as `mapdata graph <date> <sha256>` with the tar of what `pnpm osrm:build`
    wrote: `tar -cf graph.tar -C .osrm/current $(ls .osrm/current)`, at most 1.5 GiB. It installs
    `/opt/cousj/data/osrm/<date>/`, points `current` at it, starts `osrm` and asks it for one route; if none comes, the
    previous graph is put back. From then on every deploy runs the routing service: nothing is added to `.env`.
    To turn routing off, delete the link `/opt/cousj/data/osrm/current`, deploy, then `sudo docker rm -f cousj-osrm-1`.

## Test push (B13c)

Sends one push to the phone from the staging host, with no login to the server. The host's `deploy.sh` (the copy
from step 5, from a commit that has `push-test`) takes the request `push-test <persona> <run>` over the same
forced-command key, and queues one `request.created` event for that persona. The persona is one of a fixed list in
the script (fictitious students of `packages/test-fixtures/personas.json`); the request holds no SQL.

1. On the phone, sign in as that persona (username in `infra/keycloak/personas.example.md`) in the staging build, and
   allow notifications. The host refuses with a clear message until the persona has signed in and has a push token.
2. GitHub, Actions, **push-test**, **Run workflow** on `main`, pick the same persona. It runs only on `main`, in the
   `staging` environment, and only once the repository variable `STAGING_DEPLOY` is `on`.
3. The lock screen shows the generic text "You have a new ride request" (no name, place or time). One run sends one
   push (its run number is the dedupe key), and leaves one `request.created` row in that persona's inbox; to send
   another, run it again. During a deploy the host refuses with "another deploy is running": wait, then run it again. The lock works both ways: a deploy that arrives in the few seconds a test push
   holds it is refused the same way, so re-run `deploy-staging` if one goes red with that message right after a test push.

## Verification

- `sudo infra/scripts/host-audit.sh` right after the bootstrap checks the SSH settings, the sudo line and `bin/`. Expect one
  FAIL line until step 11 is done: the environment file.
- `sudo infra/scripts/preflight.sh` (from a checkout of the commit) prints `preflight: OK`, or the names of
  the variables to fix, never a value.
- Before a commit that adds or changes sign-in rules lands, run them on the host, where nothing changes (put the
  commit's full SHA for `<commit>`; the files go to a new temporary folder). It prints one PASS or FAIL line per rule
  name, never a value (the sign-in rules only: the deploy's full preflight still runs); any FAIL would refuse or roll back the deploy:
  `d=$(mktemp -d) && curl -fsSL https://codeload.github.com/christoyaz/cousj/tar.gz/<commit> | tar -xz -C "$d" --strip-components=1 && sudo bash "$d/infra/scripts/preflight.sh" signin-check`
- After the first deploy (B16c): `sudo /opt/cousj/current/infra/scripts/host-audit.sh` prints `host-audit: OK`, and the deploy
  run's `smoke.sh` lines all read PASS.
- After the first deploy of a commit with `infra/scripts/lib/host-install.sh`: `ls -l /opt/cousj/bin` shows a link
  into `bin-releases/`, and `systemctl list-timers 'cousj-*'` lists the DNS timer (the backup and drill timers once
  their scripts exist).
- After the first map data run (step 16): `/opt/cousj/mapdata.log` has a line for it, and
  `curl -sI https://tiles.<domain>/lebanon-<date>.pmtiles` answers 200 with `accept-ranges: bytes`.

- PostgREST keeps its database connections for up to 30 minutes (compose override, B101), and a session keeps the
  `alter database ... set` values of its start (`app.staff_mfa_required`, `app.env`). `deploy.sh` restarts `rest` after the
  stack is up; after a database restart outside a deploy, or a manual `alter database ... set`, run
  `sudo docker compose --project-name cousj --env-file /opt/cousj/.env -f /opt/cousj/current/infra/compose/docker-compose.yml restart rest`.

## Failed sign-ins

Auth's own container log holds errors only, so a refused sign-in is not found there. Look in the database's log for
the lines `cousj.auth.refused hook=... rule=...` (they carry a rule code, never a name) and in `auth.audit_log_entries`
for the member's own events.

## Rollback

Nothing here changes data. Running the script again puts every file it owns back as it should be (not `bin`, once deploys keep it). A wrong value: fix the file and deploy the same commit again. A lost or leaked key:
remove its `authorized_keys` line, make a new pair (step 4) and replace the GitHub secret. The trial VM can be
stopped and its data kept; do not delete it without the student's yes.

## After a Postgres image upgrade

A new image can carry new clock-change rules for Lebanon (design 03 §1.5). Straight after the upgrade, run
`select private.job_dst_reanchor();` once, as the database owner: it moves weekly trips back to their Beirut time
without waiting for the nightly run. Then read the newest `dst-reanchor` row of `private.job_runs`; a non-null `error`
names the trips that need a look. If the call itself fails (a deadlock with a member's action), run it again.
