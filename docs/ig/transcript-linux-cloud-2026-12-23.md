# Transcript: the installation guide on a Linux cloud machine

- **Date:** Wednesday 23 December 2026.
- **Commit:** `63ddb68cef47b022baba6b58f7d89e042196478f` (`main`).
- **Where:** a Linux cloud virtual machine (Ubuntu 24.04.5, 4 vCPU, 15 GB RAM, no swap, no KVM), run by Claude. **It is not a PC, and it is not the stranger test of B107**: the reader knows the project, and no phone, emulator or host was used.
- **Guide followed:** `docs/ig/01` to `10` as they stood at that commit. The fixes this run led to are in the chapters; this file records what happened **before** them.
- Output is pasted from the run and trimmed (`[…]`). Keys, tokens and secrets are replaced by `REDACTED`, the local default ones too. No `.env` file was created, read or edited.

## How this machine differed from a normal one

These are **not** guide instructions.

| Difference                                    | What was done                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Outbound HTTPS goes through a filtering proxy | left as configured; TLS checks untouched                                                                                       |
| Docker installed but not running              | `dockerd` started by hand with the proxy variables, socket made writable; no image or volume existed beforehand                |
| Docker Hub rate-limits this address           | `/etc/docker/daemon.json` has the mirror `https://mirror.gcr.io`; `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` was already set |
| pnpm store                                    | a new empty one (`pnpm_config_store_dir=/tmp/igstore`), so `pnpm install` downloaded its packages                              |
| Node                                          | 24.24.0 from `/opt/node24`, already the shell's default; Git 2.43.0, pnpm through Corepack, Docker 29.10.1                     |
| Already present                               | a `deno` on the `PATH`, Java 21 (not 17), Playwright's Chromium (`PLAYWRIGHT_BROWSERS_PATH`, browser download switched off)    |
| Missing tools                                 | no `nslookup`, no `ss`                                                                                                         |
| Agent detection                               | the Supabase CLI saw a coding agent and printed JSON where a person would see tables                                           |
| `sslip.io` names do not resolve               | one line in `/etc/hosts` (chapter 09, step 2); removed afterwards                                                              |
| Blocked hosts                                 | `dl.google.com`, `api.foojay.io`, `pkg-containers.githubusercontent.com` (ghcr.io blobs), `eu.i.posthog.com`                   |

## Steps

### Chapter 01 and 02: tools, code, first check

| Step                                                                                                                             | Result                                     |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 2.1 `git clone https://github.com/christoyaz/cousj.git` (into a second scratch folder; the rest ran in a clone made just before) | PASS, 4 s                                  |
| 2.2 `corepack enable pnpm`                                                                                                       | PASS, `pnpm --version` gives `11.28.5`     |
| 2.2 `pnpm install`                                                                                                               | PASS                                       |
| 2.2 `pnpm setup:tools`                                                                                                           | PASS                                       |
| 2.2 `pnpm dev:doctor`                                                                                                            | runs; exit 1, as chapter 01 says for Linux |
| 2.3 `pnpm verify:fast`, `gitleaks` not on `PATH`                                                                                 | **FAIL**                                   |
| 2.3 `pnpm verify:fast`, `gitleaks` on `PATH` (chapter 01's advice)                                                               | PASS                                       |

```text
$ pnpm install
Scope: all 12 workspace projects
[…]
Progress: resolved 0, reused 0, downloaded 983, added 1057, done
. prepare$ git config core.hooksPath .githooks
Done in 4.5s using pnpm v11.28.5

$ pnpm setup:tools
setup:tools: installed  gitleaks 8.30.1  /root/.cache/cousj-tools/gitleaks/8.30.1/gitleaks
setup:tools: installed  actionlint 1.7.12  […]
setup:tools: installed  zizmor 1.30.1  […]
setup:tools: installed  osv-scanner 2.6.0  […]
setup:tools: installed  deno 2.1.4  […]

$ pnpm dev:doctor
ok    Node 24.12 or newer 24.x 24.24.0
ok    pnpm 11.28.5             11.28.5
FAIL  repo at C:/dev/cousj     /home/user/freshclone/cousj
ok    hooks enabled            .githooks
FAIL  gitleaks 8.30.1          not found (pinned GitHub release, SHA-256 checked)
FAIL  .wslconfig present       missing (design 01 §5.2.1: memory=8GB, processors=4, swap=4GB)
FAIL  Docker engine running    not running (start Docker Desktop, WSL2 backend; design 01 §5.2.1)
ok    Supabase CLI 3.4.0       3.4.0
[…]
[ELIFECYCLE] Command failed with exit code 1.

$ pnpm verify:fast          (gitleaks not on PATH; 4 min 12 s)
tools test:  FAIL  checks/gitleaks-rules.test.ts
tools test: Error: ENOENT: no such file or directory, open '/tmp/cousj-gitleaks-xGPfar/report.json'
tools test: Error: ENOENT: no such file or directory, open '/tmp/cousj-seed-pii-xgPIlx/report.json'
tools test:  Test Files  2 failed | 100 passed (102)

$ export PATH="$HOME/.cache/cousj-tools/gitleaks/8.30.1:$PATH"
$ pnpm verify:fast          (4 min 5 s)
tools test:       Tests  2826 passed (2826)
docs:check: OK (rcm 115 rows, 32 features, generated docs up to date; 218 […] stubs)
env:check: OK (5 example files, 137 names, no values)
[…]
migrations-order: ok, 165 migration files have unique, growing versions after the base 63ddb68cef47
exit 0
```

`pnpm install` set `core.hooksPath` in the scratch clone, as chapter 02 says it does.

### Chapter 03: configure

Nothing to do to start the backend. PASS (nothing run).

### Chapter 04: the backend

| Step                                                       | Result                                                                                                                           |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 4.1 `pnpm mem`                                             | PASS                                                                                                                             |
| 4.1 name `idp.127.0.0.1.sslip.io` resolves                 | **FAIL** on this machine                                                                                                         |
| 4.2 `pnpm dev:up`                                          | PASS (1 min 19 s, images pulled), even with the name unresolved                                                                  |
| 4.3 addresses                                              | gateway, Studio, mail catcher answered; Keycloak answered on `127.0.0.1:8080`, not on its `sslip.io` name; no imgproxy container |
| 4.3 optional `pnpm osrm:build`                             | **FAIL**, blocked host (ghcr.io image blob); `pnpm dev:routing` not run                                                          |
| 4.4 `pnpm dev:doctor` with the stack up                    | runs; new line `local sign-in allow-lists set` is `ok`                                                                           |
| 4.4 `pnpm idp:test`, before the hosts line                 | **FAIL**, 71 of 81                                                                                                               |
| 4.4 `pnpm idp:test`, after chapter 09's hosts line         | PASS, 81 of 81                                                                                                                   |
| 4.4 `pnpm db:test`, run **after** `idp:test`               | **FAIL**, 1 of 15,074                                                                                                            |
| 4.5 `pnpm db:reset`, doctor, `pnpm dev:up`                 | PASS (the doctor's line turned `FAIL` after the reset and `dev:up` set the lists again)                                          |
| 4.4 `pnpm db:test` on the reset database                   | PASS                                                                                                                             |
| 4.5 `pnpm dev:up` while up; `pnpm dev:down`; `pnpm dev:up` | PASS; the data was still there (40 profiles, 22 trips). Run after chapter 05 had loaded it                                       |

```text
$ pnpm mem
memory-check: 15.1 GB of 15.7 GB is free. stack: ok; verify-fast: ok; verify: ok; emulator: ok.

$ getent hosts idp.127.0.0.1.sslip.io      (no output, exit 2)
$ nslookup idp.127.0.0.1.sslip.io          (command not found)

$ pnpm dev:up
[…]
{"DB_URL":REDACTED,…,"PUBLISHABLE_KEY":"REDACTED","SECRET_KEY":"REDACTED","JWT_SECRET":"REDACTED",…}
lan-env: GoTrue signs in through http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev
 Container cousj-dev-keycloak-1 Healthy
auth-gucs: set the local allow-lists and restarted GoTrue
realtime-tenant: set private channels only and the limits of infra/realtime/tenant.json; a public join refused at probe 2 of 2, […]

$ pnpm idp:test                            (before the hosts line)
TypeError: fetch failed
Caused by: Error: getaddrinfo ENOTFOUND idp.127.0.0.1.sslip.io
      Tests  71 failed | 10 passed (81)

$ echo '127.0.0.1 idp.127.0.0.1.sslip.io api.127.0.0.1.sslip.io' | sudo tee -a /etc/hosts
$ pnpm idp:test
 Test Files  4 passed (4)
      Tests  81 passed (81)

$ pnpm db:test                             (after idp:test)
# Failed test 13: "each row links to the row before it"
Files=330, Tests=15074 […]
Result: FAIL

$ pnpm db:reset && pnpm dev:up && pnpm db:test
All tests successful.
Files=330, Tests=15074 […]
Result: PASS
```

### Chapter 05: demo data

| Step                                                     | Result                      |
| -------------------------------------------------------- | --------------------------- |
| 5.3 `pnpm demo:reset --target local`                     | PASS, 64 s                  |
| 5.3 refusals: `--target staging`, no `--target`          | PASS (both refused, exit 2) |
| 5.3 `node tools/seed/seed.ts --now 2027-01-18T06:00:00Z` | PASS (832 lines of SQL)     |
| 5.5 quick check (counted with `psql`, not in Studio)     | PASS: 40 profiles, 22 trips |

```text
$ pnpm demo:reset --target local
demo:reset: supabase db reset done
demo:reset: auth-gucs done
demo:reset: realtime tenant done
demo:reset: the demo seed is loaded, dated from 2026-12-23T20:21:01.118Z

profiles=40  trips=22 (12 scheduled, 8 completed, 1 cancelled, 1 lapsed; none from a series)
trip_series=6  places=21  blocks=2  bookings=17  ride_requests=23 (17 accepted, 6 pending)  reports=4
earliest scheduled departure: 00:03:40 after the reset
```

The series added no trip: 24 December to 3 January are holidays in the seeded calendar, which covers the 7-day horizon.

### Chapter 06: the app

| Step                                                                                                | Result                                                                                                    |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 6.3 `pnpm exec supabase status -o env`                                                              | PASS: prints `API_URL` and `PUBLISHABLE_KEY` (and secret keys; values not copied)                         |
| 6.3 create `apps/mobile/.env`                                                                       | NOT RUN (no `.env` in this run)                                                                           |
| 6.5 `pnpm mobile:dev`                                                                               | PASS for the server only: `packager-status:running`; DevTools failed to install because the shell is root |
| 6.8 `COUSJ_LAN_IP=192.0.2.2 pnpm dev:up`                                                            | refused, as the guide says (not a private address)                                                        |
| 6.8 the same with `172.17.0.1` (the Docker bridge, standing in for a Wi-Fi address), `pnpm dev:lan` | PASS; **not as written**: a second hosts line for `172.17.0.1`                                            |
| 6.8 plain `pnpm idp:test` in that shell                                                             | **FAIL**, 69 of 81                                                                                        |
| 6.8 `node tools/dev/lan-env.ts pnpm idp:test` (chapter 09, section 9.3)                             | PASS, 81 of 81                                                                                            |
| 6.8 back to the default: `pnpm dev:down`, `pnpm dev:up`                                             | PASS                                                                                                      |
| 6.9 `pnpm mobile:bundle`                                                                            | PASS, 40 s                                                                                                |

```text
lan-env: COUSJ_LAN_IP must be the PC's private IPv4 address (…), written like 192.168.1.20; got "192.0.2.2"
$ pnpm dev:lan
EXPO_PUBLIC_SUPABASE_URL=http://api.172.17.0.1.sslip.io:54321
EXPO_PUBLIC_IDP_END_SESSION_URL=http://idp.172.17.0.1.sslip.io:8080/realms/usj-dev/protocol/openid-connect/logout

$ pnpm mobile:bundle
› android bundles (1):
Exported: ../../node_modules/.cache/mobile-export
```

### Chapter 07: the console

The two `VITE_*` values and `VITE_APP_ENV` were set **in the shell** (chapter 07 allows it); no `.env`.

| Step                                                                     | Result                                                                                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 7.3 `pnpm console:dev`                                                   | PASS, `http://localhost:5173/`                                                                                               |
| 7.3 pages, in a headless Chromium (script of this run, not a guide step) | `/login` as described; `/mfa` and an unknown path show "Page not found"; signed out, the Overview shows an error with a code |
| 7.4 `pnpm console:build`                                                 | PASS                                                                                                                         |
| 7.4 `playwright install --with-deps chromium`                            | PASS, but the browser was already there                                                                                      |
| 7.4 `pnpm e2e:console`                                                   | PASS, 44 tests (Chromium)                                                                                                    |
| 7.5 sign in as `lina.fares`                                              | does not return to the console, as chapter 07 says                                                                           |
| 7.6 `pnpm --filter @cousj/console test`                                  | PASS, 659 tests                                                                                                              |

```text
== /login -> /login
Sign in | This console is for CoUSJ moderators and administrators. | Sign in with your USJ account
== after Keycloak submit
requestfailed http://127.0.0.1:3000/?… net::ERR_CONNECTION_REFUSED
```

### Chapter 08: tests

| Step                                                                      | Result                                                                                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 8.2 `pnpm lint`, `pnpm typecheck`, `pnpm tokens:test`, `pnpm test`        | PASS (app: 4,409 tests; `tools/`: 2,826)                                                                                                    |
| 8.3 `db:test`, with the demo data loaded (chapters in order)              | **FAIL**                                                                                                                                    |
| 8.3 `functions:test`, demo data loaded                                    | PASS, 289                                                                                                                                   |
| 8.3 `int:test`, demo data loaded                                          | **FAIL**, 25 of 85                                                                                                                          |
| 8.3 `idp:test`, demo data loaded                                          | **FAIL**, 1 of 81                                                                                                                           |
| 8.3 all four after `pnpm db:reset` and `pnpm dev:up`                      | PASS                                                                                                                                        |
| 8.3 `db:test` again after `int:test` and `idp:test`                       | **FAIL**, 1                                                                                                                                 |
| 8.4 `pnpm e2e:console`                                                    | PASS (chapter 07)                                                                                                                           |
| 8.6 `PR_TITLE="docs(ig): …" pnpm verify`                                  | **FAIL**: unknown scope `ig`                                                                                                                |
| 8.6 `PR_TITLE="docs: …" pnpm verify`                                      | **FAIL**: not `type(scope): subject`                                                                                                        |
| 8.6 `PR_TITLE="docs(docs): …" pnpm verify`                                | **FAIL** at `native-guard`: no JDK 17 or Android SDK, `dl.google.com` and `api.foojay.io` blocked. The later checks of `verify` did not run |
| 8.7 one Vitest file; one integration file with its config; one pgTAP file | the commands work (the pgTAP file was `02-audit-log`, which failed as above)                                                                |

```text
$ pnpm db:test                             (demo data loaded)
# Failed test 10: "a null actor is the system"
# Failed test 13: "each row links to the row before it"
# Failed test 145: "the only active admin cannot be revoked (06 §5.3)"
psql:…/supabase/tests/fixtures/personas.sql:15: ERROR:  new row for relation "trips" violates check constraint "trips_driver_chk"
Files=330, Tests=539 […]
Result: FAIL
$ pnpm int:test                            (demo data loaded)
      Tests  25 failed | 60 passed (85)

$ pnpm db:reset && pnpm dev:up
$ pnpm db:test          Files=330, Tests=15074   Result: PASS
$ pnpm functions:test   ok | 289 passed | 0 failed
$ pnpm int:test         Tests  85 passed (85)     (3 min 31 s)
$ pnpm idp:test         Tests  81 passed (81)

$ PR_TITLE="docs(docs): fresh clone transcript" pnpm verify
[…]
cleartext-guard: OK (staging and production: no cleartext HTTP, 08 §16.2 permissions only)
$ node tools/checks/native-guard.ts
Error: native-guard: Gradle's staging manifest merge failed
> Cannot find a Java installation on your machine […] matching: {languageVersion=17, […]}
[ELIFECYCLE] Command failed with exit code 1.
```

### Chapter 09 and 10: troubleshooting, clean-up

| Step                                                                                      | Result                                            |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 9 `pnpm dev:doctor`, `docker ps`, `pnpm mem`, keycloak logs, `lan-env.ts --check`, `lsof` | PASS                                              |
| 9 `nslookup`, `ss`                                                                        | NOT RUN: not installed                            |
| 10.1 `pnpm dev:down`                                                                      | PASS; three `_cousj` volumes kept                 |
| 10.2 `pnpm exec supabase stop --no-backup` after it                                       | PASS; no volume left                              |
| 10.3 `docker images`, `docker system df`, `docker rmi axllent/mailpit:v1.31.3`            | PASS (13 images, 7.75 GB before the removal)      |
| 10.4 `git config --unset core.hooksPath`                                                  | NOT RUN (this run changed no Git setting by hand) |

The stack was left stopped, with no container, volume or project network; `dockerd` was stopped and `/etc/hosts` restored. The other images were left on the machine.

`pnpm exec supabase telemetry status` said `Telemetry is enabled.` during the run, and the proxy refused the CLI's connections to `eu.i.posthog.com`. `pnpm exec supabase telemetry disable` (PASS) was run before the clean-up.

## Not run

| What                                                                                  | Why                                                          |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `pnpm android:device`, the emulator (6.2, 6.4 to 6.7), `adb`                          | no Android SDK or KVM; `dl.google.com` blocked               |
| A physical phone, over USB or Wi-Fi (6.8 steps 4 to 6)                                | none attached                                                |
| `pnpm e2e:android` (8.5)                                                              | no device, app build or Maestro                              |
| Any sign-in inside the app, or of a seeded persona through the app                    | needs the above                                              |
| Staging and production, any remote database, any deploy                               | out of scope                                                 |
| Routing and map tiles                                                                 | image host blocked; the Geofabrik download was never reached |
| Windows, macOS, a plain non-cloud Ubuntu, Docker Desktop, `.wslconfig`                | not this machine                                             |
| `pnpm verify` past `native-guard`                                                     | see 8.6                                                      |
| The git hooks (`pre-commit`, `pre-push`)                                              | nothing was committed or pushed                              |
| `pnpm dev:up:checked`, removing the pnpm store, deleting the folders of 10.4 and 10.5 | not needed for the check                                     |
