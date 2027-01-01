# 13 · Quality and testing

> Sources: design 09 §4, §5.10, the CI artifacts, B101. Written at: B02a (the first CI measurements), B51 (core), B101 (the load test), B102 (the accessibility results table), B105 (complete). This chapter is the TD's CI chapter that 09 §5.10 names: the CI minutes measured at B02, B06 and B21 are recorded here. Drafted Wed 23 Dec 2026 from main at c746a93; re-verified at the B105/B106 sign-off.

## Strategy

- Tests are written first; the failing output goes in the pull request ([CONTRIBUTING.md](../../CONTRIBUTING.md), design 09 §4.2).
- A change lands only when the `ci-ok` job is green, after a review sized to the files it touches and a critique by a second, independent reviewer.
- A test already on main is never weakened to get green. A skipped test turns CI red (`tools/checks/no-skipped-tests.ts`, `tools/ci/junit-skips.ts`).
- Test data is fictitious.

## Layers

File counts were taken with `git ls-tree` on 24 Dec 2026, on `main` at `7e7c7202`. They count files, not test cases.

| Layer                                                   | Tool                               | Where                           | Files                                                                                                                                                                    |
| ------------------------------------------------------- | ---------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database: structure, row-level security, every function | pgTAP                              | `supabase/tests/`               | 360 `*.test.sql`                                                                                                                                                         |
| Mobile app                                              | Jest, React Native Testing Library | `apps/mobile`                   | 351                                                                                                                                                                      |
| Console                                                 | Vitest                             | `apps/console`                  | 70 unit files; Playwright specs in `apps/console/e2e`, and real-sign-in specs in `apps/console/e2e-stack` (run in CI on a local stack)                                   |
| Shared packages                                         | Vitest                             | `packages/*`                    | 104                                                                                                                                                                      |
| Checks, scripts, CI tools                               | Vitest                             | `tools/`, `infra/`, `security/` | 141 (19 of them integration tests, `*.int.test.ts`)                                                                                                                      |
| Edge Functions                                          | Deno                               | `supabase/functions`            | 31                                                                                                                                                                       |
| Phone end to end                                        | Maestro                            | `e2e/maestro`                   | flows for sign-in, home, pins, map, search, publish, requests, chat, arrival, trips, trip day, safety, notifications, offline, privacy, links, onboarding, accessibility |

The permission matrices `security/rls-matrix.yaml` and `security/rpc-matrix.yaml` generate the pgTAP permission tests (`pnpm rls:gen`), and CI refuses a stale generation.

## Coverage floors

The `unit` job fails below these floors:

| Code                              | Floor                   | Set in                          |
| --------------------------------- | ----------------------- | ------------------------------- |
| `tools/`                          | 90 % lines and branches | `tools/vitest.config.ts`        |
| `packages/schemas`                | 90 % lines and branches | its `vitest.config.ts`          |
| `apps/mobile/src/lib`             | 90 % lines              | `apps/mobile/jest.config.js`    |
| `apps/mobile/src/ui`, `src/theme` | 60 % lines              | same                            |
| `apps/console`                    | 70 % lines              | `apps/console/vitest.config.ts` |

## What CI runs

| Workflow                                                 | When                                     | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`pr-checks`](../../.github/workflows/pr-checks.yml)     | every pull request and merge queue entry | `static` (lint, format, types, docs, i18n, native and cleartext guards, SQL and migration rules, secret scan, Semgrep, osv-scanner, `pnpm audit`, licences, actionlint, zizmor), `unit` (tests, coverage, app bundle, console build), `db` (local stack, pgTAP, permission matrices, data inventory, types, Edge Function and sign-in tests, database lint and advisors, console Playwright), `integration` (its own stack: the integration tests, then a canary that a planted wrong policy is caught), `ci-ok` |
| [`nightly`](../../.github/workflows/nightly.yml)         | 00:00 UTC                                | a secret scan of the whole history and dependency and workflow scans; the pull request suite again if main moved or the last run was red; the Android flows beside it, while `ANDROID_NIGHTLY` is `on`                                                                                                                                                                                                                                                                                                           |
| [`weekly`](../../.github/workflows/weekly.yml)           | Sunday 04:00 UTC                         | the docs PDFs, the iOS simulator lane                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [`android-e2e`](../../.github/workflows/android-e2e.yml) | by hand, or called                       | the Maestro flows of one tag on an Android emulator against a local stack; nightly only while the variable `ANDROID_NIGHTLY` is `on`                                                                                                                                                                                                                                                                                                                                                                             |

[`eas-android-build`](../../.github/workflows/eas-android-build.yml) is a further workflow, started by hand, that only starts an Android build in Expo; it runs no test.

## Results

Only results recorded in the repository are quoted.

| Suite                                         | Result                                     | Record                                                                               |
| --------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| Mobile (Jest)                                 | 4322 passed                                | A local run with the clock moved to 5 Jan 2027, recorded in that step's pull request |
| Console (Vitest)                              | 536 passed                                 | same                                                                                 |
| Database (pgTAP)                              | 14889 passed, 325 files                    | same                                                                                 |
| Edge Function, sign-in and integration suites | no count recorded; they run in `pr-checks` | —                                                                                    |

The counts move with every change. The run on the head commit of a pull request is the current result.

## Security tests

Attack tests for sign-in, sessions, access to other members' data and Realtime channels run against the local stack (`tools/pentest/`, `tools/keycloak/`, `tools/realtime/` and `supabase/tests/`). They include request limits, injection strings and malformed requests (`tools/pentest/rate/`, `inj/`, `err/`), run by `pnpm int:test` in `pr-checks`; the injection run reaches only part of the text parameters. `security/pt-coverage.yaml` names, for each attack id it covers, the test that proves it or why none can run there; `tools/checks/pt-coverage.test.ts` fails when a named file is missing. The local test WAF has its own run, `pnpm waf:test`, which the weekly `waf-lane` workflow calls ([ADR 0026](../adr/0026-test-waf.md)).

## What is not yet proven

| Item             | State                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Maestro flows    | On an Android emulator against the local stack, every flow tagged core passed in one run on 27 Dec 2026 and again on 31 Dec on Android 14 (API 34) at normal text size, 35 of 35 (`android-e2e.yml` runs 52112021596 and 53008821957). A run on Android 11 with text at 200 % the same day failed (run 53022163681: 8 passed, 23 failed, 4 not run). No run of the flows on a phone is recorded |
| Android phone    | one recorded run of the development build ([evidence index](../../evidence/index.md), B04d); the compatibility matrix of design 09 §4.9 has no results table. The test phone is in [devices.md](../devices.md)                                                                                                                                                                                  |
| iOS              | a simulator lane ([`codemagic.yaml`](../../codemagic.yaml)); on 28 Dec 2026 each of four signed-in flows passed on an iPhone simulator against staging, never all in one run ([issue 74](https://github.com/christoyaz/cousj/issues/74)). No video or evidence-index entry is filed, and nothing is claimed on a real iPhone                                                                    |
| Accessibility    | component tests query by role and name, and `tokens:test` checks contrast. The TalkBack and font-scale results table is not built yet (B102)                                                                                                                                                                                                                                                    |
| Load test        | Partly (B101): k6 scripts and a runner, a local run and small staging read runs, the last a stepped first-search run on 26 Dec whose 55 searches all returned no trips (`evidence/load/`), and `search_trips` timing ([record](../perf/matching.md)). Publish timing, Realtime join and a staging run against the targets are not measured                                                      |
| Penetration test | Local attack tests (above), one rate-limit check on staging (26 Dec 2026, `evidence/pentest/2026-12-26/pt-rate-05.md`) and a passive web and TLS scan of staging (31 Dec, run 53035910133); the [penetration-test report](../sd/pentest-report.md) is an empty template: the self-test has not run (B99)                                                                                        |

Declared support is Android 8.0 (`minSdkVersion` 26) and iOS 16.4 (`apps/mobile/app.config.ts`). These are build settings, not tested ranges.

TODO(docs): compatibility results, E2E pass rates (B21, B105), the load test (B101), the accessibility results table (B102).

## CI measurements

GitHub bills each job rounded up to the next whole minute (Linux runners, GitHub Pro's 3,000 minutes a month, 09 §5.10). The wall time runs from the first job's start to the last job's end.

| Measured                                                                                           | Run                                | Jobs (seconds)                                                         | Wall time | Billed minutes |
| -------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------- | --------- | -------------- |
| B02a, Sat 17 Oct 2026, warm pnpm cache                                                             | `pr-checks` 39052941695, attempt 1 | `static` 38, `unit` 28, `db` 3 (placeholder), `ci-ok` 3                | 43 s      | 4              |
| B02a, same run after GitHub's SHA-pinning setting was turned on                                    | attempt 2                          | `static` 38, `unit` 23, `db` 3, `ci-ok` 4                              | 44 s      | 4              |
| B02b, Sat 17 Oct 2026, with Semgrep, osv-scanner and `pnpm audit`                                  | `pr-checks` 39068635537, attempt 1 | `static` 71, `unit` 29, `db` 4, `ci-ok` 2                              | 75 s      | 5              |
| B02c, Sun 18 Oct 2026, with the licence check and the coverage floor                               | `pr-checks` 39073233620, attempt 1 | `static` 72, `unit` 41, `db` 4, `ci-ok` 4                              | 78 s      | 5              |
| B03a, Sun 18 Oct 2026, with the real `db` job (the Supabase CLI stack, pgTAP, `db:lint`, splinter) | `pr-checks` 39078279326, attempt 1 | `static` 70, `unit` 38, `db` 180, `ci-ok` 3                            | 185 s     | 7              |
| B18 part 1, Thu 12 Nov 2026, with `native-guard` and the `idp` job                                 | `pr-checks` 43127033734, attempt 1 | `static` 645, `unit` 172, `db` 197, `idp` 216, `ci-ok` 5               | 653 s     | 23             |
| B13b, Fri 13 Nov 2026, with the `canary` job and `functions:test`                                  | `pr-checks` 43409152876, attempt 1 | `static` 564, `unit` 174, `db` 349, `idp` 215, `canary` 205, `ci-ok` 2 | 568 s     | 28             |

The scanners add about 33 s to `static`, which takes it past one billed minute. The coverage floor adds about 12 s to `unit`; the licence check about 1 s to `static`. The `db` job (B03a) takes 3 minutes, most of it pulling and starting the stack, under 09 §5.2's 8-minute target.

Measured Mon 16 Nov 2026 (B01b realign, audit of Fri 13 Nov 2026; `gh run list` and `gh run view`): 8 of the 45 `pr-checks` runs from Tue 10 to Fri 13 Nov 2026 took over 600 s from creation to last update, over 09 §5.2's 10-minute target. Three of the eight are re-runs (attempt 2, 895, 6,426 and 892 s), whose times include the wait before the re-run. The other five are 5 of the 42 first attempts (613, 656, 604, 630 and 623 s, oldest first). In those five, `static` alone took 587 to 645 s (602, 645, 587, 620 and 614 s, in the same order; the audit wrote 602 to 645 s). Its `native-guard` step (the generated Android and iOS files) takes most of `static`: 372 of its 564 s in run 43409152876. No card owns the fix yet; moving `native-guard` to its own job is one option.

No cold-cache figure was measured, and no figures were recorded after B03b, B06 or B21.
