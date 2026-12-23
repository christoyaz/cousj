# Performance baseline (B49)

Measured Wed 23 December 2026 on commit `92a6cc7`, from a clean build (the output folders removed first), in a
Linux cloud machine with 4 CPU cores and Node 24. The sizes are in bytes and in [bundle-baseline.json](bundle-baseline.json).

## Sizes (checked on every pull request)

| What                                                       | Measured    | Budget (05 §16)    |
| ---------------------------------------------------------- | ----------- | ------------------ |
| App JavaScript, Android Hermes bytecode (`staging` export) | 7,699,033 B | ≤ 6 MB: **over**   |
| Console, first load (files `index.html` names, gzip)       | 266,117 B   | none in the design |
| Console, all JavaScript and CSS (gzip)                     | 317,063 B   | none in the design |

`pnpm mobile:bundle` and `pnpm console:build` run `tools/checks/bundle-budget.ts`. It **fails** when a size is more
than 10 % over the table above: accept the growth by changing `bundle-baseline.json`, with its date and commit, in the
same pull request (the recorded exception of 05 §16). It only **warns** when the app's JavaScript is over 6 MB. **The
app is over that budget now**, by about 1.7 MB (28 %), so every app bundle warns until it shrinks or the budget changes.

"First load" counts what `index.html` names. The sign-in page then fetches its own page file and the font, which are not
in that number (its page file is in the total).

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
