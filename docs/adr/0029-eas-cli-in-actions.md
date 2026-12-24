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
