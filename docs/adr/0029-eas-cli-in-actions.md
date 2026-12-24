# ADR 0029: eas-cli in GitHub Actions

- Date: Thu 24 Dec 2026. Step: B04. Status: accepted (the student asked for the workflow).

## Decision

`eas-android-build.yml` installs `eas-cli` 28.2.0, the version the keystore runbook pins, with `npm ci` and
`--ignore-scripts` from its own lockfile (`tools/ci/eas-cli`), which fixes every package under it by integrity. The
lockfile was resolved as of 17 Dec 2026. It is apart from the pnpm workspace: nothing of the app depends on it.

| Tool    | Version | Licence | Cost                  |
| ------- | ------- | ------- | --------------------- |
| eas-cli | 28.2.0  | MIT     | $0 (Expo Free builds) |

Expo's `@expo/logger`, `steps` and `turtle-spawn` under it name BUSL-1.1 in their manifests, but the licence file each
ships is MIT.

## Consequences

- A build tool only: nothing of it ships in the app or the console.
- "Free plan only" rests on the account: it has no payment method, and Expo refuses a build past the monthly limit
  instead of billing it. On a paid plan, extra builds would be charged, and nothing here would refuse them.
- `--freeze-credentials` does not stop eas-cli making an Android keystore when an app id has none: the keystores
  (`docs/runbooks/eas-keystores.md`) must exist before the first run.
- `npm audit` on the lockfile, 24 Dec 2026: 3 high (`tar`, `ws`, eas-cli through them), 15 moderate, 2 low. The job only
  talks to Expo and packs this repository; the lockfile is checked again at each milestone dependency pass.
- Amended Thu 24 Dec 2026: the lockfile's `package.json` overrides four packages under `eas-cli` to fixed versions:
  `tar` 8.0.2 (a major version; `eas-cli` uses only `create`, `list` and `extract`, and packs the same entries with
  it as with 7.5.22), `ws` 8.23.0, `node-forge` 1.4.4 and `semver` 7.8.6 (7.x only). `npm audit` then reports 1 low
  and 14 moderate, no high. Left as they are: `glob`, `minimatch`, `ts-deepmerge`, `uuid` and `diff`, whose fixes are
  major versions under libraries that pin them, and whose input here is this repository's own files and settings.
  `tools/ci/eas-build.test.ts` holds floors for those four (and, since the line below, `uuid`). The overrides go when an `eas-cli` release carries the fixes
  (28.5.0 does not).
- Amended again the same day: `glob` 14.0.6, `minimatch` 11.0.10 (both for what was 9 or newer), `uuid` 11.1.1 and
  `diff` 8.0.3 are overridden too, and `tools/ci/osv.ts` scans this lockfile, so a new advisory in it turns CI red.
  One advisory is excepted by id in `tools/ci/eas-cli/osv-scanner.toml`, until 22 Jan 2027: `ts-deepmerge` 6.2.0
  (GHSA-87mf-gv2c-c62c), since 8.0.0 breaks a call in `eas new`, which the build never runs. A real build with these
  versions is still unproven: the first run of the workflow is that proof.
- Amended Thu 24 Dec 2026 (deps G-Q): the `ts-deepmerge` exception is gone. `ts-deepmerge` 8.0.0 (GHSA-87mf-gv2c-c62c,
  fixed there) is an override under `eas-cli`, and `tools/ci/eas-cli/osv-scanner.toml` is deleted, so any advisory in
  that lockfile turns the scan red again. The only code in `eas-cli` 28.2.0 that imports the package is
  `commands/project/new.js` (through `commandUtils/new/projectFiles.js`: `eas new`, which scaffolds a project and is
  never run here); 8.0.0 exports only a named `merge`, so that one command would fail, while `eas build` and
  `eas --version` start as before. `tools/ci/eas-build.test.ts` holds the 8.0.0 floor and
  `tools/checks/advisory-exceptions.test.ts` holds that the folder has no exception file.
