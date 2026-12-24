# ADR 0031: a pnpm patch for react-native-screens' cold-start crash (B21)

- **Status:** accepted, Thu 24 Dec 2026 (Claude, technical; the crash is the coordinator's assignment of that day)
- **Step:** B21, the Android runs. **Design:** 09 §5.6

## Context

In Android run 51561858747 (24 Dec 2026, commit a778beea) the app died in `publish/one-day-to-campus`: SIGSEGV
(`SEGV_ACCERR`) on the thread `mqt_v_js`, `UIManager::completeSurface` → `ShadowTree::mount` →
`MountingCoordinator::pullTransaction`, with the top frame in heap memory. It came 3 seconds after "Continue" in the
development launcher, before the sign-in screen, so no map was open. The same flow passed in run 51538003716.

react-native-screens 4.26.2 gives React Native a "mounting override delegate" that each `NativeProxy` creates without a
lock, and whose callback holds the raw proxy. Upstream issue 4654 reports the same stack at a cold launch, on 4.25.2
(one report on React Native 0.86 and Expo SDK 57), and says the same code is still in 4.26 and 4.27. Upstream pull
request 4413, first released in 4.28.0, keeps one listener for the life of the process, swaps its callback under a lock
and never holds the proxy. `ScreensModule` sets the listener up from both `initialize()` and `onHostResume()`.

## Decision

Carry those four files of 4.28.0 as `patches/react-native-screens@4.26.2.patch`. Not an upgrade: Expo SDK 57 pins
`react-native-screens ~4.26.0`. The library has no prebuilt Android binary, so Gradle compiles the patched source.
`tools/checks/screens-patch.test.ts` fails if the patch is lost. An upgrade to 4.28.0 or later removes the patch.

| Tool                           | Version | Licence | Cost |
| ------------------------------ | ------- | ------- | ---- |
| react-native-screens (patched) | 4.26.2  | MIT     | $0   |

## Consequences

- **Not proven:** that this race is what crashed our run (the top frame has no symbol, and the crash was not
  reproduced), and that the patched library compiles in our build (no Android SDK on the machine that made it). An
  Android run on the branch proves the second. One quiet run does not prove the first: one reporter on the issue saw
  about 1 crash in 60 launches.
- The flow stays strict: a crash is never run again.
