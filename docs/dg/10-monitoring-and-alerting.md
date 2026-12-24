# 10 · Monitoring and alerting

> Sources: design 01 §14 (observability), §13 (backups); `supabase/functions/ops-health/`, `tools/ci/uptime-probe.ts`, `.github/workflows/uptime-probe.yml`, `infra/scripts/smoke.sh`, `host-audit.sh`, `backup.sh`; the runbook `docs/runbooks/uptime-probe.md`. Written at: B52 (core draft), B100 (ADD-DOC-MAINT), B108 (final). Updated Wed 23 Dec 2026 against `main`.

**Draft status.** This chapter describes the monitoring as it exists for **staging**: the keyless health address, the health function `ops-health`, the smoke test that runs after each deploy, the watchdog probe on GitHub, and the logs. Parts of the design that are **not built yet** are marked: the routing check of `ops-health` (in the code, but `null` while the routing service is off), the REST and Realtime monitors of the probe, and error tracking (the project runs none). No alert has been seen to arrive on a real inbox; each such line says UNVERIFIED. For a production host STI may use the same pieces, or its own monitoring, as long as the health addresses below are watched.

## What is watched, and by what

| Layer                  | What it tells you                                                               | Built?                                                                      |
| ---------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| The keyless health URL | The front door is up: Caddy, Envoy and the auth service answer                  | Yes (`GET https://api.<domain>/healthz`)                                    |
| The smoke test         | A fresh deploy is correct (after each deploy, by `deploy.sh`)                   | Yes (`infra/scripts/smoke.sh`)                                              |
| `ops-health`           | The stack's inside: database, push queue lag, scheduled jobs                    | Partly (see "The `ops-health` function")                                    |
| The watchdog probe     | The same checks, from outside, every two hours, and the certificates' end dates | Yes (GitHub Actions workflow `uptime-probe`)                                |
| The host's own audit   | The host matches chapter 02 (ports, logs, files, users)                         | Yes (`host-audit.sh`; run by hand)                                          |
| Backup freshness       | The nightly backup ran                                                          | Yes, through `ops-health` (red past 26 hours; see below)                    |
| Error tracking         | Crashes of the app, the console and the functions                               | **No.** The project runs no error-tracking server (decision of 15 Dec 2026) |

There is no error-tracking server, so a crash of the app is seen only when a tester reports it. If USJ wants one, it is a new component with its own cost and privacy review; design 01 §14.3 describes the one the first design chose (GlitchTip) and the scrubbing rules any such tool would need.

## The health addresses

| Address                                             | Meaning                                                                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GET https://api.<domain>/healthz`                  | 200 with no key and no cache (`Cache-Control: no-store`). Meant also as a load balancer's or WAF's health URL (chapter 14) |
| `GET https://api.<domain>/functions/v1/ops-health`  | The detailed answer; needs the header `x-ops-token` (below)                                                                |
| The identity provider's discovery document          | The sign-in provider is up (probed on staging, where Keycloak runs)                                                        |
| `HEAD https://tiles.<domain>/style.json`            | The map tiles host (when it exists)                                                                                        |
| `GET https://console.<domain>/` and `www.<domain>/` | The console and the public pages (when they exist)                                                                         |

`smoke.sh` also checks, after each deploy, that `/healthz` is not cached, that HSTS is sent, that no `Server` header leaks, that the REST API refuses a call without a key, and that the functions runtime serves our functions (chapter 06a lists them all). A failing check fails the deploy and rolls it back (chapter 06c).

## The `ops-health` function

`ops-health` is an Edge Function that returns a small JSON answer with no member data: `{ok, env, version, checks}`. It answers `GET` and `HEAD` only (anything else gets 405), 200 when `ok` and 503 when not, so a probe that reads only the status also sees a problem.

**The token.** The caller sends `x-ops-token`; the function compares it in constant time with `OPS_HEALTH_TOKEN` from the host's environment file. Behaviour, exactly as built:

- No token set on the host, or a token under 32 characters: **503** `not_configured`, whoever calls. (`gen-secrets.sh` makes a long enough value, and `preflight.sh` refuses an empty one: chapter 03.)
- A call without the right token: **401**. The smoke test checks this on every deploy.
- Only the host and the watchdog know the token. It is not a member's key, and it is never written in this guide.

**What it checks today.**

| Check               | Meaning                                                                                                 | Turns `ok` false? |
| ------------------- | ------------------------------------------------------------------------------------------------------- | ----------------- |
| `db`                | The database answered the function's query                                                              | Yes (no answer)   |
| `outbox_lag_s`      | How long the oldest push notification due to be sent has waited                                         | Yes, above 300 s  |
| `cron_failed_24h`   | Failed runs of the scheduled jobs in the last 24 hours                                                  | Yes, if any       |
| `cron_stale`        | Names of the active jobs with no success for three of their periods (a job that never succeeded counts) | Yes, if any       |
| `outbox_failed_24h` | Push messages of the last 24 hours that gave up                                                         | No: reported only |

`version` is the commit the host runs (`COUSJ_RELEASE`, which the host scripts' compose calls set from the release folder's name), and the smoke test checks that it is the release just deployed. A scheduled job shows as stale unless it writes its success under its own name (design 03 §6); a new job that forgets this goes red three periods after it was added.

**What it checks about the host.** The age of the last backup (red above 26 hours) and the disk use (red above 80 %) come from two small files the nightly backup job leaves in `/opt/cousj/data/status`; a host that has never made a backup, or whose files are missing or old, shows red until the first backup runs (that is the point). Whether the routing service answers a short known route is checked once the routing service is deployed; until then `osrm` is `null`, meaning "not checked", not "fine". The idle-memory margin does not apply to the staging host (the Google Cloud VM of ADR 0017). In the answer, `backup_fresh` and `disk_ok` are the booleans the alert names.

## The watchdog probe

The probe is the GitHub Actions workflow `uptime-probe` (`.github/workflows/uptime-probe.yml`, script `tools/ci/uptime-probe.ts`). It runs **from GitHub's runners**, a second provider, so it still reports when the whole host or its provider is down.

**When.** Every two hours (`0 */2 * * *`, UTC), and on demand (Actions, uptime-probe, Run workflow). It is **skipped, and counts as a pass**, until the repository variable `STAGING_DEPLOY` is `on`, and it also runs only in the repository `christoyaz/cousj` on `main` (in a fork or another repository it is silently skipped, whatever the variable says); a skipped run sends nothing. A probe in the 24/7 form suits a host that is always up; for a host with up hours the cron line is changed in a pull request.

**What it reads.** Always: `GET /healthz` on the API host and the identity provider's discovery document. Each host's certificate must have **at least 14 days** left. Optional monitors are named in the variable `STAGING_PROBES`: `console`, `tiles`, `www`, `ops-health` and `idle-margin`. A name that is not in that list (a typo included) fails the run on purpose, so a mistake cannot switch a monitor off. A monitor that fails is tried once more after 10 seconds. The `ops-health` monitor reads the function above; `idle-margin` is for hosts with the idle-memory rule, so it is **not** used on the staging VM.

**Not built yet.** The design's REST monitor (`/rest/v1/` with the publishable key) and the Realtime WebSocket monitor are owed; the smoke test covers the REST side at deploy time only. The probe's certificate check and the name-list check are the only guards against a certificate that silently expires.

**What a run prints.** One line per monitor, `PASS <name>` or `FAIL <name>: <status or error class>`, then one `PASS cert <first label>` or `FAIL cert <first label>` line per host (for example `cert api`). A failing `ops-health` line names the checks that failed. It prints no address, no header and no error message.

**Where its settings live.** In a GitHub environment named `staging-probe` (deployment branch: `main` only), which holds only the secret `OPS_HEALTH_TOKEN` (the same value as on the host) and the variables `STAGING_PUBLIC_DOMAIN` and `STAGING_PROBES`. It deliberately holds nothing else: no deploy key and no reset key. The steps, in order, are in `docs/runbooks/uptime-probe.md`.

## What an alert is, and who gets it

The alert is a **failed workflow run**. GitHub e-mails a failed _scheduled_ run to the account that last changed the workflow's schedule line or last enabled the workflow, which may not be the repository owner. So, once, after the workflow is on `main`: disable and enable it from your own account, then prove it with a deliberately wrong `STAGING_PROBES` value and wait for the next scheduled run (runbook step 7). Check that your notification settings send failed-workflow mails. **UNVERIFIED:** no alert e-mail has yet been received for this repository. Treat the watchdog as unproven until the test is done once.

Limits you should know:

- A probe every two hours means an outage of under two hours can pass unseen; a short outage is seen by the smoke test only if a deploy runs. If STI needs faster detection, shorten the cron line or add a monitoring service of its own on the health addresses above.
- The alert goes to one person's mailbox. For production, STI sets a group address or its own on-call tool; the workflow can be copied or replaced, and the health addresses are the contract.
- GitHub runners reach only what is public. A host that is behind USJ's WAF or on a private network needs the WAF's health pool or an internal monitor (chapter 14).

## Logs

Logs hold **no personal data**: a user's id, an entity id, an event name, a status and a duration at most (design 01 §14.2). No name, e-mail, phone number, coordinate, message text, token, full address or query string. Design 01 §14.2 asks for a CI test that runs the end-to-end suite and fails if any log line has an e-mail, a token or a Lebanese coordinate. That test is **not built yet** (the nightly workflow lists `log-grep` among the additions of B21), so nothing proves the rule today.

| Source                                              | As built (checked by content)                                                                                                                                                                                                                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Containers                                          | Docker `json-file`, 10 MB × 5 files per container (about 14 days at staging volume); `host-audit.sh` fails if a container does not use `json-file` with 10 MB files (it does not count the files)                                                                                                            |
| Caddy                                               | An access log with addresses masked (`/16` for IPv4, `/32` for IPv6), no query string and no credentials; rolled at 10 MiB, kept 14 days (336 h)                                                                                                                                                             |
| Edge Functions                                      | The design's shared log helper that accepts only allowed fields is **not in the code yet** (no such file under `supabase/functions/_shared`); `ops-health` itself logs no token and no error text                                                                                                            |
| The other services (database, REST, auth, Realtime) | The design sets their levels (design 01 §14.1). For the database, the compose file sets `log_parameter_max_length` and `log_parameter_max_length_on_error` to 0, and the deployment's smoke test fails unless "Postgres logs no query parameters". The other services' levels are UNVERIFIED in this chapter |

To read a service's log on the host: `docker compose … logs <service>` from the current release, or `journalctl -u cousj-backup` for the backup job (chapter 09). Envoy (the API gateway) logs no request, and Storage logs only fatal errors, so that no photo name or signed link is kept: for a request or a Storage fault, read Caddy's redacted access log and the status the caller got. Logs rotate by size and age: copy what you need during an incident before it rotates (chapter 13). Supabase's own analytics stack is not run.

## The routine

| When                            | What                                                                                                    | See                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------- |
| After every deploy              | The smoke test output is green (the deploy workflow shows it)                                           | Chapter 06a, 06b                |
| Daily                           | Failed `uptime-probe` runs; the time in `/opt/cousj/backups/backup_ok` if `ops-health` is not probed    | This chapter, chapter 09        |
| Weekly                          | `restic check` (the Sunday job does a 5 % sample); disk use of the host; a look at `ops-health` by hand | Chapter 09, chapter 15          |
| Monthly                         | The restore drill; the certificates' dates; `host-audit.sh` after any change of the host                | Chapter 09, chapter 02          |
| After a change of name or token | Redo the probe's settings (`STAGING_PUBLIC_DOMAIN`, `OPS_HEALTH_TOKEN`)                                 | `docs/runbooks/uptime-probe.md` |

Read `ops-health` by hand with the token typed from the password manager. Keep the token off the command line (it would land in the shell history and the process list): send the header from standard input, as `smoke.sh` does, with `curl -s https://api.<domain>/functions/v1/ops-health -H @-` and type `x-ops-token: …` on a line of its own, then end the input. Do not run it in a screen share.

## When an alert fires

1. **Is it the whole host?** Open `/healthz`. No answer: check the provider's console and the host (chapter 02, chapter 13). TLS failures: chapter 04.
2. **The health address answers but `ops-health` is red.** Read the answer: `db: false` means the database is down or unreachable (check the `db` container and chapter 09 if the data is damaged); `outbox_lag_s` above 300 means push is stuck (the notification dispatcher or Expo's relay: users still see the in-app inbox); `cron_stale` names the jobs that stopped.
3. **A certificate line is red.** Renewal failed or the expiry is near: chapter 04.
4. **A probe fails once and is green on the next run.** Look at the line, note it, and move on. Two in a row is an incident (chapter 13).
5. After a fix, run the probe by hand (Actions, uptime-probe, Run workflow) and confirm every line reads `PASS`.

## Degradation (what members see)

Design 01 §14.6 lists the intended behaviour. The cases that matter for an operator: when push is down, notifications still appear in the app's inbox and pushes retry; when the routing service is down, distances are labelled "estimated" and publishing still works; when sign-in is down, existing sessions keep working and sign-in shows a plain message; a missed backup shows nothing to members. What alerts today: sign-in down always does (the probe always reads the identity provider's discovery document); push stuck, a stale job, a missed backup (older than 26 hours) and a disk above 80 % do when `ops-health` is in `STAGING_PROBES`; a routing outage has **no alert yet**, because no routing service is deployed to check.

## Rollback

The probe changes nothing on the host. To stop it, set `STAGING_DEPLOY` to anything but `on`, or disable the workflow in Actions. A wrong `STAGING_PROBES` is fixed by editing the variable and running the probe by hand.
