# Dependency pass: g-c

The grouped dependency pass taken before the Core gate G-C (design 09 §2.4). It is narrower than the G-F and G-Q
passes: the feature freeze is 5 days away, so it takes patch updates of direct dependencies only. Every result below is
from a real run on Sat 26 Dec 2026 (cloud session, pnpm 11.28.5, Node 24.24.0, main at 3dd2ef482).

Step: B48 · Core complete (G-C)
Design: 09 §2.4; 08 §18; S0-152; ADR 0005

## What the pass took

The newest patch of each direct dependency's current minor that is at least 7 days old, for packages Expo SDK 57 does
not pin (nothing in `expo/bundledNativeModules.json`, no React, React Native or native module).

| Package (where)                        | From    | To      | Published |
| -------------------------------------- | ------- | ------- | --------- |
| @expo-google-fonts/inter (mobile)      | 0.4.2   | 0.4.3   | 9 Dec     |
| @testing-library/react-native (mobile) | 14.1.0  | 14.1.1  | 1 Dec     |
| react-native-paper (mobile)            | 5.15.3  | 5.15.5  | 16 Nov    |
| @types/node (mobile)                   | 24.19.2 | 24.19.5 | 10 Dec    |
| @fontsource-variable/inter (console)   | 5.3.0   | 5.3.2   | 12 Dec    |
| @radix-ui/react-dialog (console)       | 1.3.5   | 1.3.6   | 17 Dec    |
| @radix-ui/react-toast (console)        | 1.3.5   | 1.3.6   | 17 Dec    |
| @tanstack/react-query (console)        | 5.108.8 | 5.108.9 | 18 Dec    |
| @expo/plist (tools)                    | 0.10.1  | 0.10.2  | 11 Nov    |

The two Radix bumps also move their internal `@radix-ui/*` packages in the lockfile; `licences.ts` counts 882
packages, 632 shipped in the app or the console. `images.lock`, the workflow files, `tools/ci/eas-cli`,
`pnpm-workspace.yaml` and every policy or check config are unchanged.

## Deferred

| Package                                                        | Newer               | Why it waits                              |
| -------------------------------------------------------------- | ------------------- | ----------------------------------------- |
| expo, expo-\*, jest-expo, @react-native/jest-preset            | SDK 57 patches, 58  | Expo SDK 57 governs them: an Expo pass    |
| react, react-dom, react-native, reanimated, worklets, screens, | patch, minor, major | pinned by Expo SDK 57                     |
| safe-area-context, gesture-handler, datetimepicker             |                     |                                           |
| async-storage 2.2.1                                            | patch (and 3.2.1)   | pinned by Expo SDK 57                     |
| @maplibre/maplibre-react-native 11.4.1, 11.5.2                 | patch, minor        | native module                             |
| vite 8.4.6, globals 17.15.1, @expo/plist 0.10.3, Radix 1.3.7,  | patch               | under 7 days old                          |
| @tanstack/react-query 5.108.10                                 |                     |                                           |
| @supabase/supabase-js 2.120.1                                  | minor               | the console's sign-in needs its own check |
| eslint 10.17.0, supabase CLI 3.7.0, @playwright/test 1.66.1,   | minor               | minor, not taken this close to the freeze |
| maplibre-gl 6.23.0, test-renderer 1.3.3, @types/react 19.3     |                     |                                           |
| react-router 8, typescript 7, jest 30 and @types/jest 30,      | major               | major                                     |
| @types/node 26, react-i18next 18, i18next 27, jsdom 31,        |                     |                                           |
| @maplibre/maplibre-gl-style-spec 27                            |                     |                                           |

Transitive packages were not refreshed on their own.

## The accepted advisory

GHSA-87mf-gv2c-c62c (`ts-deepmerge` in `tools/ci/eas-cli`), looked at again in this pass as the decisions log asks.
The newest eas-cli, 28.5.0, still asks for ts-deepmerge 6.2.0 (`npm view`), so no eas-cli update fixes it. The accepted
exception stays, until 22 Jan 2027 (`tools/ci/eas-cli/osv-scanner.toml`).

## Checks

- `pnpm install`, then `pnpm install --frozen-lockfile`: clean under the workspace's supply-chain policies.
- `pnpm audit`: `No known vulnerabilities found`. `osv-scanner` was not run here; CI runs it.
- `pnpm lint`, `pnpm typecheck`, `pnpm format:check`: clean.
- Unit tests: console 1159 (90 files), tools 4673 (183 files), mobile 6330 (456 suites), all passed.
- `node tools/checks/licences.ts`: `OK (882 packages, 632 shipped in the app or the console)`.
- `pnpm console:build`: finished (initial gzip 281476 B, total 818564 B).
- `pnpm mobile:bundle`: finished, with the warning that the JS bundle is over design 05 §16's 6000000 B budget:
  8066078 B, against 8054802 B on main's lockfile in the same session (+11276 B).

No device run was made.

## Whole `pnpm verify`, Sat 26 December 2026, on `8bec55731` (a cloud machine)

The steps of `pnpm verify` run one by one so that a failure did not stop the rest, after a local database reset. Every
step passed (lint, format, types, the doc and guard checks, unit tests, mobile bundle, console build, pgTAP, matrices,
functions, integration, canary, db lint and advisors, sign-in tests) except these three, none of which ran to a result
for want of a download this machine's network refuses:

- `pnpm native-guard`: the Gradle build could not fetch its Java toolchain (`api.foojay.io`). CI runs this guard.
- `tools/ci/semgrep.ts` and `tools/ci/osv.ts`: skipped (`semgrep.dev`, `api.osv.dev`). CI runs both.

**Correction, Sat 26 December 2026 (review).** The i18next and react-i18next bumps are withdrawn (mobile and console):
pnpm resolved the mobile app's i18next to a minor version, and then two copies broke the type check. Both stay as on
`main`. The lockfile was rebuilt from `main`'s. The runs in the sections above were made before this change. After it,
from a clean install: mobile 6370 and console 1180 tests passed; typecheck, mobile bundle, console build and
`pnpm audit` pass.
