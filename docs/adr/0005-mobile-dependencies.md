# ADR 0005: the app's first dependencies and their install rules (B04b)

- **Status:** accepted, Sun 18 Oct 2026 (Claude, the recommended options under the student's standing goal)
- **Step:** B04b (the app scaffold)
- **Design:** 05 §1, §2, §13, §18, §19.1; 01 §5.2.4; 08 §18.1, §18.4; 09 §2.3, §2.6; index S0-155, S0-156, S0-157

## Context

B04b creates `apps/mobile`, the Expo SDK 57 app, so the first packages that ship on a phone arrive. The
repository rule asks for an ADR, a licence line and a cost row for each. Installing them also met three
of our own install rules head-on: pnpm's trust policy, the advisory gates and the 7-day release age.

## Decision

These packages, at the versions pnpm's `minimumReleaseAge` (7 days) chose; the lockfile is the source of
truth. Every one is MIT except `jest-junit` (Apache-2.0) and `@resvg/resvg-js` (MPL-2.0, a build tool that
never ships); all cost $0.

| Package (in the app, `dependencies`)                       | Version (locked)      | Used for                                                        | Licence | Cost |
| ---------------------------------------------------------- | --------------------- | --------------------------------------------------------------- | ------- | ---- |
| `expo`                                                     | 57.0.27               | the SDK (05 §1)                                                 | MIT     | $0   |
| `expo-router`                                              | 57.0.25               | file-based routes (05 §3)                                       | MIT     | $0   |
| `expo-constants`, `expo-application`                       | 57.0.21, 57.0.3       | the About stub's build information (M66b)                       | MIT     | $0   |
| `expo-linking`, `expo-status-bar`                          | 57.0.12, 57.0.1       | expo-router's peers                                             | MIT     | $0   |
| `expo-dev-client`                                          | 57.0.19               | development builds, never Expo Go (05 §18.1)                    | MIT     | $0   |
| `expo-build-properties`                                    | 57.0.22               | minSdk 26 and iOS 16.4 (05 §18.2)                               | MIT     | $0   |
| `expo-system-ui`                                           | 57.0.4                | the light interface style on Android (05 §18.2; review round 1) | MIT     | $0   |
| `react`, `react-dom`, `react-native`                       | 19.2.3, 0.86.3        | the SDK 57 set (react-dom is expo-router's peer)                | MIT     | $0   |
| `react-native-screens`, `react-native-safe-area-context`   | 4.26.2, 5.7.0         | expo-router's native navigation                                 | MIT     | $0   |
| `react-native-gesture-handler`, `-reanimated`, `-worklets` | 2.32.0, 4.5.1, 0.10.1 | expo-router's peers, at Expo 57's own versions                  | MIT     | $0   |
| `i18next`, `react-i18next`                                 | 26.4.3, 17.0.16       | 05 §13.1's i18n                                                 | MIT     | $0   |
| `zod`                                                      | 4.6.5                 | `lib/env.ts` and `app.config.ts` validation (05 §18.2)          | MIT     | $0   |
| `expo-splash-screen`                                       | 57.0.10               | the splash, USJ's French colour logo on white (07 §7.3; B04c)   | MIT     | $0   |

| Package (development only, `devDependencies`)    | Version (locked)          | Used for                                                                                                                          | Licence    | Cost |
| ------------------------------------------------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---- |
| `jest`, `jest-expo`, `@react-native/jest-preset` | 29.7.0, 57.0.5, 0.86.3    | the app's unit and component tests (05 §19.1)                                                                                     | MIT        | $0   |
| `@testing-library/react-native`, `test-renderer` | 14.1.0, 1.2.0             | component tests by role and name                                                                                                  | MIT        | $0   |
| `jest-junit`                                     | 17.0.0                    | the JUnit report of the CI `unit` job (09 §5.2)                                                                                   | Apache-2.0 | $0   |
| `@types/jest`, `@types/react`, `@types/node`     | 29.5.14, 19.2.18, 24.19.2 | type definitions                                                                                                                  | MIT        | $0   |
| `eslint-plugin-react-hooks` (root)               | 7.1.1                     | React's hooks rules (09 §2.6); it supports ESLint 10                                                                              | MIT        | $0   |
| `@expo/plist` (tools)                            | 0.8.1                     | native-guard reads the generated iOS plists (B04c; already in the lockfile through expo)                                          | MIT        | $0   |
| `@resvg/resvg-js` (tools)                        | 2.6.2                     | renders the icon and splash PNGs from SVG (B04c, `pnpm brand:build`); prebuilt binaries, no install script                        | MPL-2.0    | $0   |
| `@xmldom/xmldom` (tools)                         | 0.9.12                    | native-guard reads the generated Android XML with namespaces resolved (B04c review round 1; already in the lockfile through Expo) | MIT        | $0   |

`test-renderer` is held at 1.2 because 1.3 needs React 19.3 and Expo 57 pins React 19.2.3. Not adopted:
`eslint-config-expo` (no ESLint 10 support stated; typescript-eslint's `recommended-type-checked` and the
hooks plugin carry its rules) and `eslint-plugin-react-native-a11y` (09 §2.6: role-and-name tests instead).

**Install rules, in `pnpm-workspace.yaml`:**

1. `trustPolicyExclude: expo`, the 17 `expo-*` packages the lockfile needs it for, each by exact name (no `expo-*` wildcard since the G-F pass, evidence/deps/g-f.md), `@expo/*`, `babel-preset-expo`, `jest-expo` and `semver@6.3.1`. Expo publishes its
   SDK 58 line with npm trusted publishing and its SDK 57 patches by hand, by the same team, so `no-downgrade`
   froze us on old SDK 57 patches. With these entries pnpm resolves exactly what it resolves with no trust
   check at all (tested), so nothing else is let through; every other package keeps the check. `jest-expo`
   joined on Wed 21 Oct 2026: without it pnpm refuses its SDK 57 patch 57.0.6 (`ERR_PNPM_TRUST_DOWNGRADE`,
   tested), and `expo-*` does not match its name. Dependabot ignores the updates that leave Expo 57's pinned
   set (`.github/dependabot.yml`; a test in `tools/ci/gate-wiring.test.ts` keeps the two in step).
2. Known advisories are fixed where a fix exists, and accepted with an expiry where none does (08 §18.4):
   - `uuid` (GHSA-w5hq-g745-h8pq): `xcode>uuid: 11.1.1`; xcode 3 called only `uuid.v4()` without a buffer.
     Unused since Mon 16 Nov 2026 (`evidence/deps/osv-december.md`): Expo 57.0.32 moves to xcode 4.0.0,
     which has no uuid dependency, and pnpm installs with an override that matches nothing, without an
     error. Removed in the G-F pass on Wed 23 Dec 2026 (`evidence/deps/g-f.md`): the override is gone from
     `pnpm-workspace.yaml`, and no package in the lockfile asks for `xcode>uuid` any more.
   - `decode-uri-component` (GHSA-vcc3-ghjq-m6fr, in the app's bundle through expo-router's query-string):
     `query-string>decode-uri-component: 0.5.1` (0.5.0 until Nov 2026, when GHSA-qr28-fpjm-wq7f was fixed
     in 0.5.1) and a 2-line patch that gives it back the CommonJS
     export query-string requires. Expo Router 58.0.13 drops query-string; pnpm then fails on the unused
     patch (an unused override alone does not fail, as the `uuid` one shows), which is the reminder to
     delete both.
   - `node-forge` (the 1.4.0 and 1.4.1 advisories, GHSA-86w9-cpqp-85rv among them): `node-forge: 1.4.4`
     (1.4.1 from Tue 3 Nov 2026, #60; 1.4.3 from Wed 11 Nov 2026, #70; 1.4.4 from Tue 1 Dec 2026, for
     GHSA-w73w-hhm4-q25p, 8 days old, the same maintainers, no install script and no provenance on
     either version). `node-forge: 1.5.0` from Mon 28 Dec 2026, for GHSA-4f24-j528-49r3 and the other advisories of
     27 Dec (in the root lockfile and the EAS CLI one): 1 day old, so a `minimumReleaseAgeExclude` entry,
     as for `cross-spawn` below: the same publisher as 1.4.4, no dependencies, no install script and no
     provenance on either version; of its 59 files, 53 are byte-identical to tag v1.5.0 and the other 6
     are the `dist/` bundles, built at publish and not in the repository (nothing here loads them: the
     package's entry point is `lib/`). The exclusion goes once 1.5.0 is older than 7 days. Expo's CLI and
     its code-signing package use it, in development and CI only, never in the app.
   - `glob` (GHSA-3g3m-2fjr-6pw4) and `minimatch` (GHSA-g3hv-75wg-m249), from Mon 16 Nov 2026
     (`evidence/deps/osv-december.md`): Expo 57.0.32 moves its own tooling to glob 14 and minimatch 11. Two
     overrides move the users left behind: `@expo/fingerprint>glob: 14.0.6` (14.0.4 until Tue 1 Dec 2026,
     when 14.0.6 fixed GHSA-qxr8-q827-836c; @expo/fingerprint 0.20.15
     still asks for glob 13; 0.20.16 drops glob) and `minimatch@10: 11.0.10` (11.0.5 until Tue 1 Dec 2026,
     when 11.0.8 fixed GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4 and GHSA-hqmv-qgp3-jx75; 20 days old, the
     same maintainer, now with npm provenance; 11.0.10 from Mon 7 Dec 2026, below; glob 14 shares the
     copy) (ESLint, typescript-eslint and
     @expo/fingerprint ask for minimatch 10; @eslint/config-array 0.23.6 moves to 11). They call only
     `glob()`, `new Minimatch(...).match()` and `minimatch()`, which glob 14 and minimatch 11 keep. All
     are development and CI tools, never in the app. Each override goes once its users ask for the fixed
     major themselves.
   - `glob` (GHSA-c6wh-w8c3-cv3g, every glob up to 14.0.5) and `minimatch` (GHSA-3924-r96c-gp9w, 11.0.6 to
     11.0.9), published Fri 4 Dec 2026, turned the nightly's osv-scanner red from Sun 6 Dec.
     `minimatch@11: 11.0.10` moves glob 14's copy and `minimatch@10: 11.0.10` the users above (11.0.10:
     published Mon 30 Nov, 7 days old, the same maintainer and dependencies as 11.0.8, npm provenance, no
     install script). `glob@7: 14.0.6` moves the last glob 7
     users: Jest 29 (@jest/reporters, jest-config, jest-runtime) and test-exclude 6 (coverage, through
     babel-plugin-istanbul). glob 14 has no default export and its `glob()` returns a promise, so three
     small patches (`patches/`) turn their calls into `sync()` and `glob()`: `@jest/reporters` and
     `jest-runtime` drop `.default` (and pass `windowsPathsNoEscape`, as their patterns are native paths),
     `test-exclude` stops wrapping glob in `promisify`; jest-config is left as it is (its `glob.sync()`
     serves only Jest's `projects` option, which no config here sets; on Windows it would not expand a
     pattern written with backslashes). The patches and the override go when Jest 30 (glob 10+) arrives;
     pnpm fails on a patch that no longer applies, which is the reminder. Development and CI only, never in
     the app.
   - `cross-spawn` (GHSA-ghv9-86vm-4v8m critical, GHSA-w3gc-668g-rf8f high, GHSA-m6qr-m48x-3xhh medium:
     command injections on Windows through batch files and commands that are not plain names), from Tue
     1 Dec 2026: `cross-spawn@7.0.6: 7.1.2`: @react-native/debugger-shell 0.86.3,
     @expo/spawn-async, ESLint and execa ask for ^7.0.6, and the 7-day rule held them at 7.0.6. Not 7.1.0: it is still open to the high
     one and breaks `npm` and `npx` on Windows (its %~dp0 regression, fixed in 7.1.2; checked on this PC).
     7.1.2 was 2 days old, so it is the first `minimumReleaseAgeExclude` entry, as the security-fix
     exception of design 09 §2.3 allows: the same maintainer as 7.0.6, the same three dependencies, no
     install script, its files byte-identical to tag v7.1.2, and no provenance on either version.
     Development tooling only, never the app. The override and the exclusion go once 7.1.2 is older than
     7 days and every user's range resolves to it without the override.
   - `semver` (GHSA-rfgr-cjwv-66j6, medium, CVSS 6.2, published Tue 15 Dec 2026), from Tue 15 Dec 2026:
     `semver@7.8.5: 7.8.6` and `semver@6.3.1: 6.3.2`: react-native 0.86.3, @react-native/codegen 0.86.3 and
     istanbul-lib-instrument 5.2.1 pin the affected versions exactly, so `pnpm update` alone left them; the
     other users' ranges move with it. Both fixes are the same lines' patches, published Mon 2 Nov 2026 (past
     the 7-day rule, no exclusion needed). The overrides go once those packages ask for the fixed versions.
   - `parse5` (GHSA-wp8c-jm64-5g84, high, CVSS 8.7) and `plist` (GHSA-rwwr-mcmf-whxp, high, CVSS 8.7), from Tue
     22 Dec 2026 (osv refused both in the nightly of that day): `parse5@8.1.0: 8.1.1` (jsdom 30, the console's Vitest
     environment) and `plist@3.1.1: 5.0.1` (simple-plist 1.3.1, under xcode 4
     and Expo's config plugins, which call only `parse()` and `build()`). Both fixes were published in Nov 2026
     (past the 7-day rule). parse5 7.3.0 has no fixed 7.x: it came only from jsdom 20 and `@types/jsdom` 20,
     through `jest-expo`'s `jest-environment-jsdom`, which only the web preset uses, and the app's tests run
     in React Native's environment. `jest-expo>jest-environment-jsdom: -` removes that branch (pnpm's `-`
     removes a dependency). plist 5 is ES modules only: Node 24 requires it, and `apps/mobile/jest.config.js`
     has Babel transform `plist/`. Development and CI only, never the app. The `-` override goes with
     `jest-expo`'s dependency on jsdom 20 or if the web preset is used; the plist one when xcode or
     simple-plist asks for plist 5.
   - The advisories of Thu 31 Dec 2026 (47 in the two lockfiles, on `glob`, `minimatch`,
     `@isaacs/nonrecursive-glob-match`, `ws`, `js-yaml` and `tar`): `@expo/fingerprint>glob: 15.0.14`,
     `glob@7: 15.0.14`, `glob@14: 15.0.14` (Expo's tools ask for ^14), `minimatch@10: 11.0.26`,
     `minimatch@11: 11.0.26`, `ws@7: 7.5.16`, `ws@8: 8.23.4`, `js-yaml@3: 3.15.3` and `js-yaml@4: 4.3.3`;
     in the EAS CLI lockfile also tar 8.2.3 (8.2.1 has its own advisory). No ignore entry. glob 14 has no
     release free of GHSA-ph72-6qx5-m2gq and GHSA-w4g8-mp59-hhc3. Node 24 loads the ES module build of glob 15 (its
     `module-sync` export condition), and the two patches that call `sync()` through Babel's interop now call `.default.sync()`.
     `glob@15.0.14`, `minimatch@11.0.26` and `@isaacs/nonrecursive-glob-match@1.1.13` were 6 days old, so
     they are dated `minimumReleaseAgeExclude` entries (the EAS lockfile also takes tar 8.2.3, 3 days old,
     and keeps the same path-scurry 4.1.5 and nonrecursive-glob-match 1.1.13 as the root): the same
     publishers as before, no install script, npm provenance naming each project's own tag (read, not
     cryptographically verified: the verifier's host is blocked in the cloud). `ws` and `js-yaml` have no
     provenance: their files are byte-identical to their tags, except js-yaml 4.3.3's six `dist/` bundles,
     built at publish. The exclusions go once each is older than 7 days. Development and CI only.
   - `vite` (GHSA-p4f5-76q4-ffq7, critical, CVSS 9.1, first refused by osv in CI on Wed 16 Dec 2026), from
     Wed 16 Dec 2026: no override; the console's range moves from ^8.3.4 to ^8.3.7, the fixed patch of the same
     line (published Mon 9 Nov 2026, past the 7-day rule). It brings vite's own rolldown 1.2.19 (it asks for
     ~1.2.18) with its optional WebAssembly binding. Console build tooling only, never the app.
   - `ws` (GHSA-37g9-w4hg-h9qr) and `terser` (GHSA-6jpm-p5cq-9q44), from Tue 1 Dec 2026: no override, since
     every user's range admits the fix; the lockfile moves ws 7.5.13 to 7.5.14 (React Native, Metro, its
     dev middleware and react-devtools-core ask for ^7), ws 8.22.0 to 8.23.0 (Expo's CLI and jsdom; 8.23.1
     is under 7 days old) and terser 5.51.2 to 5.51.4 (Metro's minifier and Vite ask for ^5; 5.51.4 is the
     newest past 7 days and keeps the fix of 5.51.3). The same maintainer, no install script, the same
     dependencies and no provenance on either side of each move.
   - Where no fixed version exists, the advisory is accepted: `osv-scanner.toml` holds each one with its
     reason and an expiry at most 30 days away, and blocks again on that date; `audit.ignore` lists the
     same ids (a test keeps them equal, and another keeps this list in step with the overrides). GitHub's
     Dependabot alerts stay open on purpose, as a reminder. The first entries were `node-forge`, `braces`
     and `sprintf-js`, until 2026-11-17; #60 fixed node-forge and dropped the two unused ones.

## Consequences

- No copyleft package ships; `pnpm licences` passes (494 packages shipped in the app).
- Every 30 days at most, each accepted advisory comes back: fixed by then, or renewed with a fresh reason.
- Expo's packages move together: at that same monthly review, `node tools/expo.ts development install
--fix` takes Expo 57's latest patches as one set (after the 7-day release age). Dependabot ignores every
  version update of `expo` and the packages Expo pins (Wed 21 Oct 2026, after #45 bumped them out of step);
  its security updates still come, since the rules name update types only.
- The SDK 58 upgrade removes the decode-uri-component override and patch, and may let node-forge go when
  forge 1.4.1 ships.

## Amended Tue 10 Nov 2026 (S0-163)

Routine version updates no longer open pull requests: every ecosystem in `.github/dependabot.yml` sets
`open-pull-requests-limit: 0`. They are taken in one grouped dependency pass per milestone (before each
gate: G-F, G-C, G-Q, each G-X, G-FREEZE), in its own PR, with the 7-day release age. Design 09 §2.4 names
its branch (`deps/<gate, lower case>`) and its footer (`Step: <the gate's step id>`).

- The monthly advisory review stays, and with it `node tools/expo.ts development install --fix` for Expo's
  set. The grouped pass does not bump `expo` or a package Expo pins one by one: they still move only together.
- The monthly advisory review gains one line: it also checks the container images of
  `infra/compose/images.lock` and the pinned Actions for security releases, and takes one that is a security
  fix at once, in a `deps/…` pull request, without waiting for the gate. GitHub raises no Dependabot security
  update for a container image or for an Action pinned by SHA, so nothing else brings those fixes.
- The ignore rules stay in `.github/dependabot.yml`, with their test. While the limit is 0 they do nothing
  for version updates; they apply again if the limit is raised.
- Dependabot's security updates still open their pull requests and follow the step rules (S0-150). In
  practice they exist for the npm lockfiles only.

## Amended Wed 2 Dec 2026 (deps)

The first image taken by the monthly review's container line: PostgreSQL 17.12's security release reaches
`infra/compose/images.lock` as `supabase/postgres:17.12.0.002`. That image moves only with the Supabase CLI
(`stack-parity`), so the same `deps/supabase-cli-3` pull request takes the CLI's major version, 2.122.0 to
3.4.0, with its ADR 0001 line. Both are past the 7-day release age: no `minimumReleaseAgeExclude` entry.

- Corrected Wed 23 Dec 2026 (B22, G-F pass): rule 1 above no longer lists `expo-*` (rewritten in place by that pass); rule 2's `xcode>uuid` override is removed; the 17 names the check flagged are listed one by one in `pnpm-workspace.yaml`, so a new Expo package gets no exemption until a pass lists it.
