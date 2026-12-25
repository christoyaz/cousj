# ADR 0033: the iOS sign-in alert and the phone flows (trap F3, B21)

- **Status:** accepted, Fri 25 Dec 2026 (Claude, technical). It records what the iOS lane already does (B06, Thu 24 Dec).
  Not yet seen on a simulator (below).
- **Step:** B21. **Design:** 01 §16 (trap F3), 09 §4.5 and §5.5, 05 §6.1 step 4

## Context

iOS opens sign-in in `ASWebAuthenticationSession`. Before the page loads, the system asks whether the app may use the
address to sign in, and a flow that does not answer stops there. Design 01 gives the fixes to try in order: (a)
Maestro taps the alert; (b) `preferEphemeralSession` in the `e2e` build only; (c) an `e2e`-only sign-in bootstrap,
proven absent from release bundles.

## Decision

Option (a). The signed-in iOS suites build the `staging` app (`codemagic.yaml`, `ios-sim-signed-in`), which keeps the
browser session and so is asked. `e2e/maestro/common/sign-in.yaml` waits for the alert on iOS and taps "Continue".
No test holds that step: the one that looks for "Continue" also finds the "About you" button of the same file.

(b) is built (`apps/mobile/src/features/auth/sign-in-build.ts`, only when the build's `appEnv` is `e2e`), but no iOS
lane signs in with that build: it is built unsigned, which the Keychain refuses, and staging does not allow its
callback. (c) is not needed, and would put a second way to sign in into the app's code.

## Consequences

- The step depends on the alert's button being "Continue": an English simulator. A lane in another language, or an iOS
  version that renames the button, must change the flow.
- A flow that signs out on iOS meets the same alert (the test server's logout page opens in the same kind of session)
  and must tap it the same way. No iOS flow signs out today.
- **Not proven:** no run of the sign-in flow on an iOS simulator has been recorded. B21's "done when" still needs the
  video of `auth-01`, showing the tap and Home.
