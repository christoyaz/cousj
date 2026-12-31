# Runbook: the staging watchdog, `uptime-probe` (B17)

- **Purpose:** every two hours a GitHub runner, a second provider, asks every public staging host if it is up and
  reads each certificate's end date. A failed run is the alert: GitHub e-mails you about a failed scheduled run.
- **Trigger:** once, in the same sitting as the host (after `docs/runbooks/staging-host.md`); again after the
  host's name or `OPS_HEALTH_TOKEN` changes, and whenever a service in the list below comes into use.
- **Who:** the student, in the repository's Settings on GitHub. Claude never sets a variable or a secret and
  never sees a value (01 §6.4). The names below are the only things to type.
- **Sources:** design 01 §14.4, §14.5, §5.4.6; 09 §5.1, §5.12; `.github/workflows/uptime-probe.yml`;
  `tools/ci/uptime-probe.ts`.

## Steps

1. **The environment.** Settings, Environments, New environment: `staging-probe`. No required reviewer (a
   schedule cannot wait for one). Deployment branches and tags: Selected branches, `main` only.
2. **Its secret.** In `staging-probe`, add the secret `OPS_HEALTH_TOKEN`: the same value as `OPS_HEALTH_TOKEN` in
   the host's `/opt/cousj/.env` (printed by `gen-secrets.sh`). It is used for `ops-health` and `idle-margin` only, so until one
   is switched on (step 4) the secret may stay empty or missing.
3. **Its variables.** In `staging-probe`, add the variable `STAGING_PUBLIC_DOMAIN`: the bare name of the base
   domain, the one the host's `PUBLIC_BASE_DOMAIN` holds (for example `cousj-staging.duckdns.org`; no `https://`,
   no slash, no port). The probe then reads `api.<domain>` and `idp.<domain>` from it.
4. **The optional probes.** Add the variable `STAGING_PROBES` in `staging-probe`, a comma list of the monitors
   that exist on the host now. Leave it empty at first. The names (anything else, a typo included, fails the
   run on purpose): `console`, `tiles`, `www`, `ops-health`, `idle-margin`.
   - `console`, `tiles`, `www`: add the name when that site answers (the console arrives with B18c, the tiles
     with B14a, the public pages with B43).
   - `ops-health`: add it once the `ops-health` function is deployed (01 §14.5) and step 2 is done.
   - `idle-margin`: only if staging runs on option (a), Oracle (01 §5.4.6). It reads the same `ops-health`
     answer, so name it with or after `ops-health`. In the first run of the day and in a manual run, the run
     fails unless `checks.idle_margin.ok` is true: a margin that is gone, missing or unreadable fails too.
     Do not add it on an Azure host.
5. **The switch.** Last, the repository variable `STAGING_DEPLOY` is `on` (Settings, Secrets and variables,
   Actions, Variables; the deploy workflow reads the same variable). While it is not `on`, every run is skipped, which
   counts as a pass and sends no e-mail.
6. **Check it.** Actions, uptime-probe, Run workflow (branch main). Every line reads `PASS`.
7. **Make sure the alert e-mail reaches you.** GitHub e-mails a failed scheduled run to the person who last
   changed the workflow's `schedule` line, or who last turned the workflow on again, not to the repository
   owner (GitHub Docs, "Notifications for workflow runs": read on 17 Dec 2026, UNVERIFIED for this
   repository). The change may have landed through the lander App, so do this once after the first merge:
   Actions, uptime-probe, "..." menu, Disable workflow, then Enable workflow, from your own account. Then
   prove it once: set `STAGING_PROBES` to a bad name (for example `x`), wait for the next scheduled run
   and check that the failed-run e-mail arrives; then put the variable back and run it by hand.

## What a run says

One line per monitor: `PASS <name>` or `FAIL <name>: <status or error class>` (a 503 from `ops-health` also names
the failed checks and stale jobs, for example `cron_stale: saved-search-match`); then one `cert <host>` line per
probed host (`FAIL ... days left, under 14` below two weeks). It prints no address, no header and no message of
an error. A monitor that fails is tried a second time after 10 seconds. The `idle-margin` check of 01 §5.4.6 is
read only by the first run of the day (00:00 and 01:00 UTC) and by a manual run; if GitHub drops or delays the
00:00 run past 02:00 UTC, that day's margin is not read.

The schedule `0 */2 * * *` is for option (a) (24/7). On option (b), Azure, the design wants `0 5-19/2 * * *`
until the freeze (09 §5.1): change that line in the workflow, in a pull request, and redo step 7.

## Verification

- A manual run is green, then stop one service on the host (`docker compose stop <service>` by the student, in a
  quiet minute) and run it again: the matching line reads `FAIL`. Start the service again. A manual run
  does not prove the e-mail: step 7 does.
- Settings, Notifications on your GitHub account (the page github.com/settings/notifications): "Actions" notifications for failed workflows are on, by
  e-mail.

## Rollback

Set `STAGING_DEPLOY` to anything but `on`, or disable the workflow in Actions: the watchdog stops, nothing else
changes. A wrong value: fix the variable and run it again by hand.
