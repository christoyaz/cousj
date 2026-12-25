# ADR 0033: the iOS sign-in alert and the phone flows (trap F3, B21)

- **Status:** accepted, Fri 25 Dec 2026 (Claude, technical). Not yet seen on a simulator (below).
- **Step:** B21. **Design:** 01 §19 (trap F3), 09 §8.3, 05 §6.1 step 4

## Context

iOS opens sign-in in `ASWebAuthenticationSession`. Before the page loads, the system asks whether the app may use the
address to sign in. Maestro may not be able to answer that alert on the simulator. Design 01 gives the fixes to try
in order: (a) Maestro taps the alert; (b) `preferEphemeralSession` in the `e2e` build only; (c) an `e2e`-only sign-in
bootstrap, proven absent from release bundles.

## Decision

Option (b). The sign-in opens an ephemeral browser session when the build's `appEnv` is `e2e`, and only then
(`apps/mobile/src/features/auth/sign-in-build.ts`; `sign-in-flow.test.ts` and `WelcomeRoute.test.tsx` hold both
values). An ephemeral session shares no cookie with the browser, so iOS has nothing to ask about and shows no alert
(Auth0.swift's FAQ on `prefersEphemeralWebBrowserSession`, read Fri 25 Dec 2026:
<https://github.com/auth0/Auth0.swift/blob/master/FAQ.md>). The iOS lane builds the `e2e` profile (`codemagic.yaml`).

(a) is not used: it depends on the text of a system alert, which changes with the iOS version and language. (c) is not
needed, and would put a second way to sign in into the app's code.

## Consequences

- `development`, `staging` and `production` keep the shared session, and so show the alert; a person taps "Continue".
- The `e2e` build does not keep Keycloak's session between sign-ins, so each sign-in asks for the persona's password.
- **Sign-out is not covered.** The test server's logout page (`signOut`, non-production only) still opens a shared
  session, so an iOS flow that signs out would meet the alert. No iOS flow signs out today. When one is added, either
  the logout opens ephemerally too (there is no browser session to end in that build) or the flow taps the alert.
- **Not proven:** no run of the sign-in flow on an iOS simulator has been recorded. B21's "done when" still needs the
  simulator video of `auth-01`; if the alert shows there, this ADR is replaced.
