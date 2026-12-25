# 08 · Run the tests

> Sources: design 09 §4.1 (layers and tools), §4.11 (flake policy); the root `package.json` scripts `test`, `lint`, `typecheck`, `tokens:test`, `verify:fast`, `verify`, `db:test`, `functions:test`, `int:test`, `idp:test`, `e2e:android`, `e2e:console`; `tools/vitest*.config.ts`; `tools/ci/functions-test.ts`; `tools/e2e-android.ts`; `tools/e2e-console.ts`; `apps/console/playwright.config.ts`; `e2e/maestro/launch.yaml`; `.githooks/pre-push`; `.github/workflows/pr-checks.yml` (jobs `unit`, `db`, `integration`), on `main`, Fri 18 Dec 2026, updated Thu 24 Dec 2026. Written at: B52 (draft), B107 (complete). Updated Wed 23 Dec 2026 against `main`.

**Draft status.** Written from the scripts, their configuration and the CI workflow; the commands of sections 8.2 to 8.4 and 8.7 were then run on a Linux cloud machine on Wed 23 Dec 2026 ([the Linux transcript](transcript-linux-cloud-2026-12-23.md)). `pnpm verify` (8.6) did not finish there, and the app end to end (8.5) was not run. A statement that still depends on a run says UNVERIFIED.

## 8.1 The layers at a glance

| Command                              | Layer (design 09 §4.1)                                                                                                         | Needs the stack (chapter 04)?           | Needs else                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------- |
| `pnpm lint`, `pnpm typecheck`        | ESLint (no warning allowed); `tsc` for the packages, the app and the console                                                   | no                                      | `pnpm install`                                             |
| `pnpm test`                          | Unit: Vitest in `packages/*`, `tools/` and the console, Jest (`jest-expo`) with React Native Testing Library in the app        | no                                      | gitleaks on the PATH for some `tools/` tests (section 8.2) |
| `pnpm tokens:test`                   | The design tokens, including every contrast pair                                                                               | no                                      |                                                            |
| `pnpm db:test`                       | Database: pgTAP through `supabase test db`                                                                                     | **yes**                                 |                                                            |
| `pnpm functions:test`                | Edge Functions: `deno check`, `deno lint`, `deno test`                                                                         | no (it opens sockets on 127.0.0.1 only) | Deno at the pinned version                                 |
| `pnpm int:test`                      | Integration: personas sign in through Keycloak and call the real RPCs, Realtime and push-token paths; the demo seed; the races | **yes**, with Keycloak (`pnpm dev:up`)  |                                                            |
| `pnpm idp:test`                      | Sign-in claims, GoTrue and the two auth hooks against Keycloak                                                                 | **yes**, with Keycloak                  |                                                            |
| `pnpm e2e:console`                   | Console end to end: Playwright and axe behind Caddy                                                                            | **yes**                                 | Docker, Playwright's browsers                              |
| `pnpm e2e:android -- --suite <name>` | App end to end: Maestro flows                                                                                                  | the backend if the flow signs in        | an Android emulator or phone, a development build, Maestro |

Design 09 §4.1 puts the integration tests under `tests/integration/`; as built, they are `*.int.test.ts` files next to the code they test under `tools/` (`tools/realtime`, `tools/push`, `tools/seed`, `tools/races`, `tools/keycloak`). The design table also lists the nightly, compose smoke, load and security layers, which have their own chapters of the deployment and security guides, not this one.

## 8.2 Without the stack: the fast layers

Nothing here starts Docker.

```text
pnpm lint
pnpm typecheck
pnpm test
pnpm tokens:test
```

`pnpm test` runs the `test` script of every workspace package that has one (`pnpm -r --if-present test`): Vitest for `packages/*`, `tools/` and the console, Jest for the app. The app's and the console's scripts also collect coverage, and the Vitest configuration of `tools/` fails below 90 % lines and branches (design 09 §4.12 has the floors per area).

**Some `tools/` tests run the real `gitleaks` binary** (for example `tools/checks/gitleaks-rules.test.ts` and `tools/seed/seed.test.ts`) and need it on the `PATH`. On a Linux or CI machine, `node tools/ci/fetch-tool.ts gitleaks` downloads the pinned build (SHA-256 checked) into `node_modules/.cache/tools/bin`, which you then add to the `PATH`; `pnpm setup:tools` installs every pinned tool once per user instead. Chapter 01 has the platform caveat: `tools/ci/versions.json` pins gitleaks for `linux-x64` only, so on Windows or macOS you install it by hand. A test that cannot find it fails with an error about a missing report file, not about gitleaks (seen in the run of Wed 23 Dec 2026).

Before every push the repository's `pre-push` hook runs a scope of these checks (design 09 §2.7). Run the whole fast set yourself with:

```text
pnpm verify:fast
```

It is `lint`, `typecheck`, `test` and then the repository checks: `docs:check`, `env:check`, `profile-guard`, `compose-guard`, `tokens:check`, `i18n:check` and `migrations-order`. The hook runs it, or a narrower version for a push that only touches docs or packages; allow up to 10 minutes.

## 8.3 With the stack: the database, the integration and the sign-in tests

These suites want a database **with no data in it**. If you loaded the demo data (chapter 05), or ran `pnpm int:test` or `pnpm idp:test` before, rebuild it first. This **deletes everything in the local database**:

```text
pnpm db:reset
pnpm dev:up
```

Otherwise, just start the backend (chapter 04: `pnpm dev:up`). Then, in this order:

```text
pnpm db:test
pnpm functions:test
pnpm int:test
pnpm idp:test
```

- **`pnpm db:test`** runs every `.sql` file of `supabase/tests/` with pgTAP. `database/` and `hooks/` are written by hand, one file per step; `rls/` and `rpc/` are **generated** from `security/rls-matrix.yaml` and `security/rpc-matrix.yaml` by `pnpm rls:gen` and never edited by hand (`pnpm rls:gen --check` fails on a stale file). Each file runs in its own rolled-back transaction, so a run leaves the database as it was. But some files assume an empty database and **fail on one that holds data**. With the demo data loaded: `database/02-audit-log`, `database/04-identity-roles` and `fixtures/personas.sql` fail, the last with `violates check constraint "trips_driver_chk"`, and many files then run no test. After `pnpm idp:test` or `pnpm int:test`: `database/02-audit-log` fails at "each row links to the row before it". `pnpm int:test` (the demo seed tests) and `pnpm idp:test` also failed with the demo data loaded. On a reset database all four commands passed (15,074 pgTAP, 289 Deno, 85 integration, 81 sign-in tests; `int:test` took 3 min 30 s). Run `pnpm demo:reset --target local` afterwards if you want the demo data back.
- **`pnpm functions:test`** needs Deno at the version `tools/ci/versions.json` pins: it refuses another version. `pnpm setup:tools` installs it (chapter 01).
- **`pnpm int:test`** and **`pnpm idp:test`** both sign personas in through Keycloak, so the sidecar must be up. Each sets the sign-in allow-lists first (and `int:test` the Realtime tenant too) in its own set-up step, so a `pnpm db:reset` before them does no harm, and `int:test` runs one file at a time on purpose (its configuration sets `fileParallelism: false`), so the realm does not see a burst a phone would not send; the `idp:test` configuration says the same in a comment but does not set it, so its four files may run in parallel. They do need Keycloak running.

CI runs the same commands in two jobs side by side, each on a fresh stack: `db` runs pgTAP, Deno, the sign-in tests and the console end-to-end run, and `integration` runs the integration suite and then the canary.

## 8.4 The console end to end

```text
pnpm e2e:console
```

The stack must already run, and Docker pulls the Caddy image the first time. The script reads only the stack's API URL and publishable key from `supabase status`, builds the console against them, serves the built files with Caddy in a container named `cousj-console-e2e` on **port 8088**, runs Playwright (`apps/console/e2e`: the response headers, the shell, and the staff pages against fake APIs) and stops the container. Port 8088 must be free: a local tile server on the same port would clash (design 01 §5.2.2 plans one; chapter 04 says it is not built). The specs check that the page sends no content-security-policy violation, run axe for accessibility, and check what the console stores in the browser (design 06 §13.3).

By default only Chromium runs, as in CI pull requests; the nightly adds Firefox and WebKit through `CONSOLE_E2E_BROWSERS=chromium,firefox,webkit`. The Firefox projects run with the preference `browser.tabs.remote.useCrossOriginOpenerPolicy` off (`apps/console/playwright.config.ts`): without it Playwright's Firefox sometimes never finishes the first page load behind Caddy's `Cross-Origin-Opener-Policy` header, so Firefox's own isolation by that header is not exercised there (the header itself is still checked). Playwright's browsers must be installed once: CI runs `pnpm --filter @cousj/console exec playwright install --with-deps <browsers>`; on a developer machine the same command without `--with-deps` is the likely form (UNVERIFIED: not run for this chapter).

## 8.5 The app end to end

```text
pnpm e2e:android -- --suite launch
```

This runs the Maestro flows of `e2e/maestro` that carry the tag you name, on the running emulator or the connected phone. It needs the Android toolchain of design 01 §5.2.1, Maestro (`MAESTRO_BIN` if set, else the pinned 2.11.0 install under `%LOCALAPPDATA%\cousj-tools` on Windows, else `maestro` on the `PATH`; `docs/devices.md` has the setup), the development build installed, the Expo dev server up (`pnpm mobile:dev`) and `adb reverse tcp:8081 tcp:8081`. No usage report is sent to Maestro's maker (`MAESTRO_CLI_NO_ANALYTICS`, ADR 0007).

**What exists.** The top folder holds `launch` (tags `launch` and `smoke`) and `ios-about`; `e2e/maestro/config.yaml` names the sub-folders Maestro reads (`common/`, which holds sub-flows, is left out on purpose); `find/` has two partial flows that cannot pass yet; nine flows of design 05 §19.2 are written: `auth-01` (`auth/sign-in.yaml`, suite `auth`, scene DS-01), `home-01` (`home/where-to-campus.yaml`, suite `home`, scenes DS-03 and DS-06), `pin-01` (`pins/no-permission-no-drag.yaml`, suite `pin`, scene DS-11) and `map-01` (`map/sheet-heights.yaml`, suite `map`, scenes DS-03 and DS-07), `pub-01` (`publish/one-day-to-campus.yaml`, suite `publish`, scene DS-02), `find-01` (`find/search-request.yaml`, suite `find`, scenes DS-03, DS-06 and DS-11), `chat-01` (`chat/quick-reply.yaml`, suite `chat`, scene DS-05), `arr-01` (`arrival/arrived-wrap-up.yaml`, suite `arrival`, scene DS-07) and `a11y-01` (`a11y/font-scale-2.yaml`, suite `a11y`), each also tagged `core`. They sign in as a fictitious Keycloak persona through `common/sign-in.yaml`, which needs the persona's password from the environment, never from a file: export `MAESTRO_PERSONA_PASSWORD` (and `MAESTRO_PERSONA_USERNAME`, default `karim.haddad`) before `pnpm e2e:android`, or call `maestro test -e PERSONA_PASSWORD=<value> e2e/maestro/auth/sign-in.yaml` (the local value is in `infra/keycloak/personas.example.md`; the staging value is the student's). **None of these nine has been run**: they are UNVERIFIED until a phone or emulator session runs them, and every selector and string was read from the code and `packages/i18n/en.json` of 22 Dec 2026, not seen on a screen. Each flow's header says what it does not cover: `home-01` does not tap a map marker; `home-01` and `pin-01` place the point by a tap on the map and were written before the demo layer gained common spots (`places` rows); `map-01` covers M17, M28 and M36, and its second part `map/sheet-heights-results.yaml` covers M23 and M26 (it needs `SEARCH_DAY` and a passenger, so it is not in the `core` suite); `pub-01` and `find-01` set a time through `common/set-time.yaml`, which works on Android only (Maestro cannot turn the iOS wheels) and whose time-dialog box ids come from the Android sources; the knobs of these flows (`CAMPUS_CODE`, `SEARCH_DAY`, `DRIVER_NAME`, `OTHER_NAME`, `QUICK_REPLIES`) are given with `maestro test -e NAME=value`, which `pnpm e2e:android` does not pass, so it runs their defaults (`find-01` needs `SEARCH_DAY` and stops in words without it); `find-01` and `chat-01` run as `MAESTRO_PERSONA_USERNAME=maya.khoury`, and `find-01` and `pub-01` need `pnpm demo:reset` before each run; `chat-01` checks the quick-reply chips only with `QUICK_REPLIES=shown` on a trip day. `arr-01` runs the driver's side by default and the passenger's with `ARR_SIDE=passenger` (as `maya.khoury`, after the driver's run, opened by the trip day's link because Home stops offering an arrived trip; the driver's run needs `pnpm demo:reset` first, and a late one skips Start trip); `a11y-01` does not set the font scale: the lane does, with `adb shell settings put system font_scale 2.0`, and screenshots are read by a person for cut-off text. "About you" (M06b) has its screen and route; `common/sign-in.yaml` handles it if it shows. The other flows of §19.2 are NOT BUILT. iOS has no local run: it is tested only on cloud simulators (the `ios-lane`), and nothing about iOS behaviour is claimed without a lane video.

## 8.6 The whole suite

```text
pnpm verify
```

runs everything CI runs, locally: the fast layer, formatting, the PR-title check, the commands of section 8.3 (not the end-to-end runs), the security scans (Semgrep, OSV, `pnpm audit`, licences, gitleaks on the branch), the app and console builds, and the generated-file checks. It needs the full stack and the tools of chapter 01, takes much longer than `verify:fast`, and is meant to be run once per milestone or to reproduce a red `ci-ok`. The title check needs a pull-request title of the form `type(scope): subject`, with a scope from its own list, for example `PR_TITLE="chore(docs): local verify" pnpm verify` (in PowerShell, `$env:PR_TITLE = 'chore(docs): local verify'` first). Run it on a reset database (section 8.3). One of its checks, `native-guard`, runs Gradle: it needs **JDK 17, the Android SDK (with `ANDROID_HOME` set on Linux)** and access to Google's Maven repository (`dl.google.com`). In the run of Wed 23 Dec 2026 the machine had neither, and `pnpm verify` stopped there: it has not been seen to pass from this guide.

## 8.7 When a test fails

- The deterministic layers (Vitest, Jest, pgTAP, Deno, integration) never retry: a failure is a real bug in the code or in the test (design 09 §4.11). Read the first failure, not the last.
- Run only the failing file while you fix it: for Vitest, `pnpm --filter @cousj/tools exec vitest run <file>` (an integration file ends in `.int.test.ts`, which the default configuration leaves out: add `--config vitest.int.config.ts`, or `vitest.idp.config.ts` for the sign-in tests); for pgTAP, `pnpm db:test` runs every file, so a single file is run with `pnpm exec supabase test db <path>`, for example `pnpm exec supabase test db supabase/tests/database/02-audit-log.test.sql`.
- A `db:test` or `int:test` failure that is not about your change often means the stack is stale: `pnpm db:reset`, then `pnpm dev:up`, then the command again.
- Chapter 09 collects the usual causes (memory, ports, name resolution).
