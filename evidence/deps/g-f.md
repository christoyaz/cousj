# Dependency pass: g-f

The grouped dependency pass taken before the foundations gate G-F (design 09 §2.4), with the two planted-failure
proofs the gate asks for. Every output below is pasted from a real run on Wed 23 Dec 2026 (cloud session, pnpm
11.28.5, Node 24). Only what needs no person is here; the rest of G-F (device checks, the tag) is not part of it.

Step: B22 · Foundations gate (G-F)
Design: 09 §2.3, §2.4; 08 §18; S0-152; ADR 0005

## What the pass took

`pnpm update -r --filter '!@cousj/mobile'`: the newest version each declared range allows, for the console, the
shared packages and the tools, under the 7-day release-age rule (`minimumReleaseAge`). The lockfile has 1059 packages (1042 before) and passes
the supply-chain policies (`pnpm install --lockfile-only`: `✓ Lockfile passes supply-chain policies`).

| Package                             | From             | To                |
| ----------------------------------- | ---------------- | ----------------- |
| @radix-ui/react-dialog, react-toast | ^1.3.4           | ^1.3.5            |
| i18next                             | ^26.5.11         | ^26.7.2           |
| lucide-react                        | ^1.89.0          | ^1.93.0           |
| react-i18next                       | ^17.1.9          | ^17.1.13          |
| react-router                        | ^7.18.5          | ^7.18.8           |
| @tailwindcss/vite, tailwindcss      | ^4.3.4           | ^4.3.5            |
| @testing-library/dom                | ^10.4.1          | ^10.4.2           |
| @types/node                         | ^24.19.0         | ^24.19.5          |
| @types/react, @types/react-dom      | ~19.2.2, ~19.2.0 | ~19.2.18, ~19.2.7 |
| @vitejs/plugin-react                | ^6.2.1           | ^6.3.1            |
| vite                                | ^8.3.7           | ^8.4.4            |
| vitest                              | ^5.0.5           | ^5.1.2            |
| globals                             | ^17.0.0          | ^17.15.0          |
| prettier                            | ^3.9.10          | ^3.10.3           |
| typescript-eslint                   | ^8.72.1          | ^8.76.0           |

Also in this pass: the `xcode>uuid` override is removed (its own comment said it goes in the next grouped pass;
xcode 4.0.0 has no uuid dependency, so it matched nothing), and `@vitest/coverage-v8` moves with vitest because it
peers on the exact vitest version.

One package name is new in the lockfile: `napi-windows-process-start-time@0.1.0`, a win32-only optional
dependency that vite 8.4.4 declares itself (a native addon; it can load on a Windows PC, never on the Linux CI).

Held on purpose:

- `@supabase/supabase-js` stays at 2.118.0 (2.120.1 is in range). The console's sign-in (PKCE exchange, the
  memory-only session, sign-out) was checked against 2.118; a newer client gets its own check first.
- `apps/mobile` is outside the pass (its manifest and direct versions are unchanged). Its resolved tree can still
  move through shared transitive packages: `vaul` now takes radix dialog 1.3.4 (was 1.2.0), and part of the tree
  takes `@babel/core` 7.29.20 beside 7.29.7. Whether radix reaches the native bundle is not proven here;
  `pnpm mobile:bundle` finished and the mobile suites passed. The Expo pass will re-check it. Mobile's own
  React, React Native and `react-native-*` versions are Expo SDK 57's, and a move belongs to an Expo pass, not to this
  one. `pnpm outdated` shows them (react 19.2.3, reanimated 4.5.1 and others) and they are unchanged.
- `eslint` stayed at 10.13.0: pnpm kept the version the manifests prefer (its warning names the override that
  would move it to 10.17.0; none is added).

Checks after the pass: `pnpm lint`, `pnpm typecheck` and `pnpm format:check` clean; `pnpm test`: console 725,
mobile 4467, packages (push 12, i18n 6, net 23, design-tokens 467, schemas 775, api-client 553) and tools 2873
passed (two tools files need `gitleaks` on the PATH and pass with it); `pnpm console:build` and
`pnpm mobile:bundle` finished.

## Expo packages by exact name

`trustPolicyExclude` held `expo-*`. With the wildcard removed, `pnpm install --lockfile-only` named exactly the
packages whose publishing trust is weaker than an earlier version's: expo-asset, expo-build-properties,
expo-constants, expo-crypto, expo-dev-client, expo-dev-launcher, expo-dev-menu, expo-glass-effect, expo-linking,
expo-location, expo-modules-autolinking, expo-modules-core, expo-modules-jsi, expo-notifications, expo-router,
expo-splash-screen and expo-task-manager. Those 17 are listed by name now (`pnpm-workspace.yaml`), and the lockfile
passes again with no change. The list can only get stricter: a new Expo package gets no exemption until a pass
lists it. `expo` itself, `@expo/*`, `babel-preset-expo` and `jest-expo` are unchanged.

## Planted-failure proofs

1. Trust downgrade. With `expo-task-manager` removed from the list:

```
$ pnpm install --lockfile-only --ignore-scripts
[ERR_PNPM_TRUST_DOWNGRADE] 1 lockfile entries failed verification:
  expo-task-manager@57.0.24 High-risk trust downgrade for "expo-task-manager@57.0.24" (possible package takeover)
```

2. A GPL package in each shipped bundle. A local package `planted-gpl-proof` (licence `GPL-3.0-only`) added to
   `apps/console`, then to `apps/mobile`, then `node tools/checks/licences.ts`:

```
licences: refused (design 09 A3)
  - planted-gpl-proof@1.0.0: GPL-3.0-only is copyleft and ships in the app or the console (design 09 A3)
```

Both runs gave the same refusal. Each change was undone (`git checkout -- .`, then `pnpm install
   --frozen-lockfile`); the branch holds neither.
