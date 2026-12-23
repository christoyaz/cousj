# 15 · Operations and maintenance

> Sources: design 09 §9.2 (DG chapter 15), §3.6 (the runbook format: purpose, trigger, steps, verification, rollback); the runbook index `docs/runbooks/README.md` and the runbooks it links; `infra/scripts/*`, `infra/systemd/*`; `.github/workflows/uptime-probe.yml`, `nightly.yml`, `weekly.yml`; chapters 02, 04, 06a to 06c, 09, 10, 11 and 13; `docs/handover/first-week-for-sti.md`. Written at: B52 (the runbook index), B100 (the runbooks and the maintenance calendar), B108 (final). Updated Wed 23 Dec 2026 against `main`.

**Draft status.** This chapter says what recurs, what already runs by itself, and what a person must do. The runbooks of B100 are **not yet written**, so many rows below point at a chapter of this guide or at a script, not at a runbook; a row marked NOT BUILT names a recurring task for which the repository has no tool. A line marked UNVERIFIED has no run behind it. Chapter 11 (upgrades, patching and key rotation) is drafted from the scripts and files, and says for each secret what can be done today; its runbooks are still planned. The calendar is repeated in `docs/handover/first-week-for-sti.md`: when one changes, change the other (design 09 §9.2).

## What runs by itself

| What                               | Where                                                | When                                                                                                                                                                                                                                                                        | Chapter |
| ---------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| The nightly encrypted backup       | the host's systemd timer `cousj-backup`              | every night at 00:30 UTC                                                                                                                                                                                                                                                    | 09      |
| The restore drill                  | the timer `cousj-restore-drill`                      | on the 1st of each month at 05:00 UTC                                                                                                                                                                                                                                       | 09      |
| The DuckDNS name update            | the timer `cousj-dns-update`                         | 2 minutes after boot, then every 5 minutes (staging only; chapter 02 explains why it exists on every host)                                                                                                                                                                  | 02      |
| `restic check` of a 5 % sample     | the backup job itself                                | on Sundays                                                                                                                                                                                                                                                                  | 09      |
| Security updates of the OS         | `unattended-upgrades` (installed by the host script) | daily, by the OS                                                                                                                                                                                                                                                            | 02      |
| Certificate renewal                | Caddy, with ACME                                     | automatic; STI's certificates are renewed by STI                                                                                                                                                                                                                            | 04      |
| The watchdog probe                 | GitHub Actions `uptime-probe`                        | every two hours; a failed run is e-mailed by GitHub to the person who last edited the schedule line (UNVERIFIED), and the job is skipped, with no e-mail, until the repository variable `STAGING_DEPLOY` is on. After the hand-over, STI must know who actually receives it | 10      |
| The scheduled jobs in the database | `pg_cron`                                            | each job on its own schedule; `ops-health` shows a stale or failed one                                                                                                                                                                                                      | 10      |
| Retention and export clean-up      | `pg_cron`: `privacy-retention`, `export-sweep`       | daily at 00:15 UTC (export records, rate-limit counters, idempotency keys); hourly at minute 20 (export files of no live export). Other retention steps are not built                                                                                                       | 12      |
| The repository's own checks        | GitHub Actions `nightly` and `weekly`                | nightly at 00:00 UTC; weekly on Sundays at 04:00 UTC                                                                                                                                                                                                                        | —       |
| A staging deployment               | GitHub Actions `deploy-staging`                      | on every change that lands on `main`, until the first release candidate (chapter 06b)                                                                                                                                                                                       | 06b     |

Nothing else is automatic. In particular, **no image, package or key is updated unless a person does it**.

## The maintenance calendar

"Built" means the tool exists and has been merged; it does not mean it has run on a production host.

| When                             | What                                                                                                        | Runbook                                                                                    | State today                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Daily                            | Read the watchdog's alert, if any. Check that `backup_ok` is last night's.                                  | 01 §14.4–§14.6 (chapter 10)                                                                | Built. `ops-health` turns red when the backup is older than 26 hours. There is no error-tracking server to read (decision of 15 Dec 2026): a crash of the app is seen only when someone reports it.                                                                                                                              |
| Weekly                           | `restic check`; the vulnerability scan of the images (Trivy); disk use.                                     | restore (`docs/runbooks/backups.md`), RB-PATCH, RB-DISK                                    | `restic check` is built (Sundays). The Trivy job is **NOT BUILT** (named in `weekly.yml` as to come). Disk use turns `ops-health` red above 80 %. RB-DISK is planned.                                                                                                                                                            |
| Monthly                          | The restore drill; the OSRM routing refresh; OS patching; the audit-log review.                             | restore; RB-OSRM-REFRESH; RB-PATCH; AG chapter 09                                          | The drill is built and on a timer. The OSRM refresh is **NOT BUILT** (`infra/osrm` holds only a README). OS patching is done by `unattended-upgrades` for security fixes; a planned reboot is a manual step (RB-PATCH, planned). The audit-log review has no tool: `private.verify_audit_chain()` checks the chain (chapter 13). |
| Monthly, in the repository       | The refresh of the image digests in `images.lock` and the Supabase compose, after a security release.       | RB-PATCH, RB-UPGRADE-STACK (chapter 11)                                                    | By pull request; `supabase-docker-diff.sh <commit>` shows what changed upstream. After handover this is STI's to schedule.                                                                                                                                                                                                       |
| Quarterly                        | The map files refresh; the review of dependency and stack upgrades.                                         | RB-TILES-REFRESH, RB-UPGRADE-STACK                                                         | The host side is built: `deploy.sh mapdata tiles <date> <sha256>` takes a tar over the deploy key and checks it (chapter 07). A scheduled workflow that builds and sends the files is not on `main` (UNVERIFIED how STI would run it).                                                                                           |
| Yearly, before the academic year | The holiday calendar and the campus list; the Expo SDK, the Android target API and the stores' iOS minimum. | RB-CALENDAR, RB-UPGRADE-APP                                                                | Campuses have database calls but no console page, and the calendar has neither page nor call (B44: **NOT BUILT**). The 2026-27 campuses and holidays arrive by migration. The mobile upgrade is chapter 08 and chapter 11.                                                                                                       |
| At expiry                        | Credentials that expire; certificates that are not renewed by themselves.                                   | RB-CERT, RB-03                                                                             | See "Dates to put in STI's calendar" below.                                                                                                                                                                                                                                                                                      |
| On an event                      | An incident; a lost authenticator; a deletion request; a failed job; load growth; a client ID change.       | RB-IR (chapter 13), RB-MFA-RESET, deletion requests, RB-JOBS, RB-SCALE-OUT, RB-AUTH-RELINK | Chapter 13 for an incident. The others are planned runbooks, not written. The deletion tool is **NOT BUILT** (B43; a member's data export is built); a failed job is read in `ops-health` (`cron_failed_24h`, `cron_stale`).                                                                                                     |

### Dates to put in STI's calendar

- **The identity provider's client secret** (a USJ Entra registration): 6 to 12 months from creation (design 01 §8.4.1). Rotate it before it ends; never change the registration (chapter 05).
- **The backup credential.** On staging, the SAS token of the backup container expires on a date the student chose (1 March 2027 or later, `docs/runbooks/backups.md`). Production's backup credential is STI's, with its own date.
- **STI's TLS certificates**, if Caddy does not renew them through ACME (chapter 04; behind the WAF STI's certificates are used). The watchdog reports certificate end dates (chapter 10) but only for the hostnames it probes.
- **The store accounts and signing keys** (chapter 08): the annual fees and the keys' lifetime are STI's and USJ's.
- **The competition's staging host.** The Google Cloud trial credit that pays for staging ends on 28 February 2027, and the trial is never upgraded (`docs/runbooks/staging-host.md`). After that date staging is rebuilt elsewhere (chapters 02 and 09) or left to lapse.

## Day-to-day tools

Every one of these is a script of `infra/scripts/` (installed in `/opt/cousj/bin` or run from `/opt/cousj/current/infra/scripts`). None prints a secret.

| Task                                            | Command                                                          | Chapter  |
| ----------------------------------------------- | ---------------------------------------------------------------- | -------- |
| Prepare a bare host                             | `bootstrap-host.sh` (once)                                       | 02       |
| Check the host's hardening                      | `host-audit.sh`                                                  | 02       |
| Write the host's environment file               | `env-assemble.sh` (once; never with `--force` on a running host) | 03       |
| Print fresh secrets (to a terminal)             | `gen-secrets.sh`                                                 | 03       |
| Check the environment file                      | `preflight.sh`                                                   | 03       |
| Release a commit                                | `deploy.sh <commit>`                                             | 06a, 06b |
| Put the previous console back                   | `deploy.sh console-rollback`                                     | 06c, 07  |
| Check that a release works                      | `smoke.sh`                                                       | 06a      |
| Make the first administrator                    | `bootstrap-admin.sh` (after the person signed in once)           | 06a      |
| Back up now                                     | `backup.sh`                                                      | 09       |
| Put the demo data on staging (never production) | `demo-reset.sh check`, then `demo-reset.sh`                      | IG 05    |
| Look inside a snapshot; replace the live data   | `restore.sh <snapshot>`; `restore.sh <snapshot> --live`          | 09       |
| Prove the backup restores                       | `restore-drill.sh`                                               | 09       |
| Update the DuckDNS name (staging)               | `dns-update.sh`                                                  | 02       |
| See what changed in the vendored Supabase files | `supabase-docker-diff.sh <upstream commit>` (from a checkout)    | 11       |

## The runbook set

The runbook index (`docs/runbooks/README.md`) is the single list; the annex of this guide repeats it. A runbook has five parts (design 09 §3.6): purpose, trigger, steps, verification, rollback. The state of each, at this draft's date:

- **Written:** the staging host (`staging-host.md`), the push credentials (`push-credentials.md`), the EAS keystores (`eas-keystores.md`), the backups and the restore (`backups.md`), the staging watchdog (`uptime-probe.md`) and the staging demo reset (`demo-reset.md`, not yet run on the host). These were written for the **staging** host and the student; STI adapts them for production.
- **Covered by a chapter, not yet a runbook:** the incident (chapter 13, RB-IR); the rollback (chapter 06c); the identity setup and the secret's rotation (chapter 05); the host preparation (chapter 02, the "Docker install runbook" the build steps mention).
- **Planned for B100, none written:** RB-03 (rotation), RB-MFA-RESET, deletion requests, `release.md`, RB-OSRM-REFRESH, RB-TILES-REFRESH, RB-PATCH, RB-UPGRADE-STACK, RB-UPGRADE-APP, RB-CERT, RB-CALENDAR, RB-JOBS, RB-DISK, RB-SCALE-OUT, RB-AUTH-RELINK.

Open question for the project team: where the "kill switch" runbook that design 06 §13.5 asks every console step to update belongs. The design's list of runbooks (09 §9.2) does not name it; RB-IR's containment table (chapter 13) is where its content is today.

## What STI owns after the hand-over

CoUSJ delivers the code, the scripts, this guide and the runbooks. From the hand-over (design 01 §5.5), STI decides the hypervisor, the operating system, the network, the certificates, the monitoring and the backup target, and it runs the calendar above. The first-week list for STI (`docs/handover/first-week-for-sti.md`) is the start; the accounts inventory (`docs/handover/accounts-inventory.md`) names who owns each account.

## Verification

- Each row of "What runs by itself" can be seen working: `systemctl list-timers 'cousj-*'` lists the three timers; `sudo cat /opt/cousj/backups/backup_ok` is last night's time; the last scheduled run of `uptime-probe` on GitHub is green.
- Every date of "Dates to put in STI's calendar" is in a calendar STI reads, with a reminder weeks before it.
- Each recurring row has a named person or role who does it.

## Rollback

A maintenance task is undone by its own runbook's rollback (design 09 §3.6). For a patch or an upgrade that went wrong, chapter 06c; for data damage, chapter 09.
