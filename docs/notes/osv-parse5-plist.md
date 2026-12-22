# osv-parse5-plist

The nightly and every pull request were red on osv-scanner (parse5 and plist, 22 Dec 2026); fixed by real updates, no ignore entry.

Notes as built:

- Cause: osv-scanner (08 §18.1) refused 3 lockfile entries at `cc4cb845`, in `security-deep` and in `pr-suite / static`, and in no other job: parse5 7.3.0 and 8.1.0 (GHSA-wp8c-jm64-5g84, high, fixed in 8.1.1, no fixed 7.x) and plist 3.1.1 (GHSA-rwwr-mcmf-whxp, high, fixed in 5.0.1). Both were published after the lockfile was last refreshed.
- parse5 8.1.0 (jsdom 30, the console's Vitest environment) moves to 8.1.1 by the override `'parse5@8.1.0'`, the same major. parse5 7.3.0 came only from jsdom 20 and `@types/jsdom` 20, both pulled in by `jest-expo`'s `jest-environment-jsdom`, which only `jest-expo/web` uses; the app's preset is `jest-expo` (React Native's environment) and its tests are `@jest-environment node` or React Native's, and no 7.x fix exists. The override `'jest-expo>jest-environment-jsdom': '-'` removes that branch (52 packages leave the lockfile: 54 entries out, 2 in). Nothing here runs Jest in jsdom: if the web preset is ever used, this override goes first.
- plist 3.1.1 (through simple-plist 1.3.1, xcode 4, `@expo/config-plugins`, so only Expo's prebuild tools and the config-plugin tests) moves to 5.0.1 by the override `'plist@3.1.1'`. simple-plist calls only `parse()` and `build()`, which 5.0.1 keeps. plist 5 is ES modules only: Node 24 requires it natively, and Jest 29 cannot, so `apps/mobile/jest.config.js` adds `plist/` to the packages Babel transforms (the preset's own list, otherwise unchanged). This only lets plist load under Jest: simple-plist's `parse()` and `build()` would not work there (Babel's CommonJS output has no default export), and no test calls them.
- Side effect found by `pnpm verify:fast`: `@types/jsdom` (gone with jsdom 20) had put the DOM types (`RequestInfo`, `URLSearchParams` in a template, `WebSocket`) in scope of the Node packages' tests by accident; without it `pnpm typecheck` and `pnpm lint` failed in `packages/api-client` tests and `tools/**/*.int.test.ts` (39 lint errors, 10 type errors). `packages/api-client/tsconfig.json` and `tools/tsconfig.json` now say `lib: [ES2023, DOM, DOM.Iterable]` (design 09 §2.5 amended), which is the environment those files were checked in before, and the other Node packages stay without DOM; no rule or file is excluded, and `pnpm typecheck` and `eslint tools packages` are clean again.
- Proof: before the Jest change, `plugins/__tests__/with-dev-cleartext.test.ts` failed on `plist/dist/index.js` ("Jest encountered an unexpected token"); after it, that suite and the 270 others pass (3851 tests). `expo config` resolves, `pnpm mobile:bundle` exports the Android bundle, the console's Vitest passes, and `simple-plist` parses and builds a plist on Node 24. osv-scanner itself cannot run in the cloud VM (api.osv.dev is refused by the proxy), so its proof is the first CI run of this pull request.
- CI's `unit` job failed twice on this pull request's head with Vitest's 5 s default in two different `smoke.sh` tests of `tools/checks/host-scripts.test.ts` (each runs the script six times; the runner took 218 s for that file against 162 s in the nightly of the same morning, and the diff touches no host script). The file already gives its whole-run deploy tests 30 s (`RUN_MS`) for the same reason; the `smoke.sh` describe now has the same limit. A wait, not a weaker assertion; no test is skipped.
- No `osv-scanner.toml` entry, no `audit.ignore` entry, no change to `tools/ci/osv.ts` or its severity limit. The three overrides are lifted when the owners' own ranges move (jest-expo without the jsdom 20 dependency, xcode or simple-plist on plist 5).

## CHANGELOG

### Fixed

- deps: osv-scanner is green again: parse5 8.1.1 (GHSA-wp8c-jm64-5g84) and plist 5.0.1 (GHSA-rwwr-mcmf-whxp) by overrides, and Jest's jsdom 20 branch (parse5 7.3.0, no fix) is removed; the nightly of 22 Dec is fixed.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tue 22 Dec 2026 | B02b | Cloud thread (Claude Sonnet): read the red nightly's osv log, fixed parse5 and plist by overrides, proved the Jest, Expo config and bundle runs. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                | Recorded in full                                        |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Tue 22 Dec 2026 | deps | Decided by Claude: the two December osv advisories are fixed, not accepted. parse5 8.1.1 and plist 5.0.1 by overrides; jest-expo's unused jsdom 20 branch (the only parse5 7.3.0, with no fixed 7.x) is removed; Jest transforms plist 5 (ES modules only). No ignore entry, no change to osv.ts or its severity limit. | `docs/notes/osv-parse5-plist.md`, `pnpm-workspace.yaml` |
