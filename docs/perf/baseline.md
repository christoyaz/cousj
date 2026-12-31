# Performance baseline (B49)

Console sizes measured Thu 24 December 2026 (the app's on 27 December, below), first on commit `c2d5d9a`, from a clean build (the output folders removed first), in a
Linux cloud machine with 4 CPU cores and Node 24. The sizes are in bytes and in [bundle-baseline.json](bundle-baseline.json).

## Sizes (checked on every pull request)

| What                                                       | Measured    | Budget (05 §16)    |
| ---------------------------------------------------------- | ----------- | ------------------ |
| App JavaScript, Android Hermes bytecode (`staging` export) | 8,221,117 B | ≤ 6 MB: **over**   |
| Console, first load (files `index.html` names, gzip)       | 267,901 B   | none in the design |
| Console, all JavaScript and CSS (gzip)                     | 804,987 B   | none in the design |

**New app baseline (the student, Sun 27 December 2026):** the app's JavaScript is 8,221,117 B on `main` at
`7c00d59d5`, so the check now fails above about 9.04 MB (the same 10 %). It grew from 7,479,338 B with the features
landed since 24 December. The console figures keep their 24 December measurements.

The console's total was measured again on 24 December 2026 with the campus map preview (ADR 0025): the map library
is a chunk read only on a campus page. The console's first load is that of `c2d5d9a`.

`pnpm mobile:bundle` and `pnpm console:build` run `tools/checks/bundle-budget.ts`. It **fails** when a size is more
than 10 % over the table above: accept the growth by changing `bundle-baseline.json`, with its date and commit, in the
same pull request (the recorded exception of 05 §16). It only **warns** when the app's JavaScript is over 6 MB. **The
app is over that budget now**, by about 2.2 MB (37 %), so every app bundle warns until it shrinks or the budget changes.

"First load" counts what `index.html` names. The sign-in page then fetches its own page file and the font, which are not
in that number (its page file is in the total).

## Cutting the app's JavaScript (24 December 2026)

On the same commit, clean build, the same machine:

| Build                                                          | Bytes     |
| -------------------------------------------------------------- | --------- |
| Before                                                         | 7,724,916 |
| Zod's messages in English only (`apps/mobile/metro.config.js`) | 7,479,338 |

**The design's target is missed by 1,479,338 B.** **6 MB is not reached**, and no cut that certainly changes nothing for a member gets there. What is left, as the
size of each part's JavaScript before minifying (the bytecode is roughly 0.6 of it), from Expo Atlas on the build before the cut:

| Part                                                     | JavaScript | Can it go?                                                             |
| -------------------------------------------------------- | ---------- | ---------------------------------------------------------------------- |
| `react-native-reanimated`                                | 1,548 KB   | Core library; the sheets and animations use it                         |
| `react-native`                                           | 1,497 KB   | The framework                                                          |
| The app's own screens (`src/features`, `src/ui`)         | 1,487 KB   | Only by removing features                                              |
| `expo-router`                                            | 1,195 KB   | The navigation                                                         |
| `zod` without its locales                                | 580 KB     | `zod/mini` would mean rewriting every schema                           |
| `react-native-paper`                                     | 711 KB     | Its unused components could go with tree shaking (below)               |
| `@supabase` (auth, storage, database, realtime)          | 870 KB     | The app never uses storage (130 KB); leaving it out means stubbing it  |
| Icon names (`@expo/vector-icons`, `expo-symbols` tables) | 329 KB     | A list of only the icons used, which every new icon would have to join |

### Paper's unused components (24 December 2026)

A release build now imports each Paper component from its own file (`apps/mobile/babel.config.js`, Paper's own Babel
plugin, with `paper-mappings.js` for the one name its list misses). On `main` at `77e06df9`, same machine, clean
builds: **7,716,082 B before, 7,494,291 B after** (221,791 B less, `pnpm mobile:bundle`). The plugin alone, without the added name, made the
bundle 36,743 B larger (7,752,825 B), because one import of Paper's index brought the whole library back.
`src/__tests__/paper-mappings.test.ts` fails when the app imports a name the mappings do not know. **Still over the
6 MB budget, by 1,494,291 B.**

Expo's experimental tree shaking (`EXPO_UNSTABLE_TREE_SHAKING`) with the cut above gave **7,060,294 B** (about 0.4 MB
less) in a trial. It is marked unstable and changes how every module is bundled, so it is tried only after the Android
lane (`e2e-android` in Actions) has a working emulator run. Even with it and every stub above, the bundle would stay over 6 MB.

### The student's decision (Thu 24 December 2026)

The 6 MB limit stays as a warning and is reported as **missed**; no feature is removed for it. On `main` at
`8f5ba7de`, with Paper's cut in, `pnpm mobile:bundle` gives **7,532,802 B: 1,532,802 B over**. Expo's tree shaking
stays on a branch until a phone run.

## Console load time (measured once, not checked)

The sign-in page served by `vite preview` on the same machine, headless Chromium 159, public configuration answered by
a stand-in, 7 cold loads, medians:

| What                                  | Median |
| ------------------------------------- | ------ |
| First contentful paint                | 276 ms |
| "Sign in" heading seen by the browser | 266 ms |
| `load` event                          | 181 ms |

No network delay, TLS, server compression or host is in these numbers, so they only show a change in the build, not
what a member of staff waits on staging. They are not checked in CI, where timings vary too much.

To repeat: `pnpm --filter @cousj/console build`, then `vite preview`; in a new browser context each time, open `/login`
with `/config.js` and `get_public_config` answered by stand-ins, and read the navigation and paint timings.

## Not measured: needs a phone or an Android build

- Cold start and warm start, tab switches, search to results, pin picker and sheet frame times.
- Chat round trip and live-car latency (two devices), trip-day memory and live-sharing battery.
- Android download size (`bundletool get-size total`): needs the signed app bundle from a build, which this machine
  can't make.
