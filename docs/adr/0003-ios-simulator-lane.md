# ADR 0003: The iOS simulator lane (Xcode 26.6, scene support off) (B06)

- **Status:** proposed, Wed 11 Nov 2026 (Claude); accepted once the first Codemagic run is green on the
  student's account (this ADR's "Consequences" list what waits for it)
- **Step:** B06
- **Design:** 01 AR-9, §16, ARCH-11; 05 §17, §18; 08 §23 P1.8; 09 §5.1, §5.5, §5.10, §5.12; `BUILD-STEPS.md`
  B06 (with the S0-144 privacy-manifest check)

## Context

No Mac is available, so iOS evidence comes from cloud simulators (01 AR-9). A simulator build needs no Apple
account. 01 §16 picks Codemagic's personal free tier (250 macOS M2 minutes a month, 500 when read on 21 Sep 2026; no card) as the primary
lane, with EAS simulator builds and GitHub `macos-26` as fallbacks. Expo SDK 57 needs Xcode 26.4 or later;
Codemagic offers Xcode 26.4 to 26.6 (09 §4.9). The B06 card asks for Xcode 26.6 to be asserted, and for the
built `.app` to be checked for `PrivacyInfo.xcprivacy` (S0-144). The PLAN §4.5 note and 05's stack table record that Expo 57.0.23
added opt-in UIKit scene support (`ios.enableSceneSupport` in `expo-build-properties`), meant for the iOS 27
SDK.

## Decision

1. **Codemagic, workflow `ios-sim-lane`** (`codemagic.yaml`): the e2e profile is prebuilt
   (`node tools/expo.ts e2e prebuild -p ios --clean`) and built for the simulator with
   `xcodebuild … -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO`, both with `GIT_COMMIT` set to the commit
   Codemagic built: expo-constants reads `app.config.ts` again during `xcodebuild`, and that run sets the
   commit the About screen shows. It never starts on a push (`triggering.events: []`).
   _Added Thu 24 Dec 2026 (B06): the signed-in workflow `ios-sim-signed-in` builds the staging app and signs it ad hoc
   (`CODE_SIGN_IDENTITY=-`, no Apple account), so the sign-in can use the Keychain; no run has proven it._
2. **Xcode 26.6**, the newest Codemagic offers and its default, selected in `codemagic.yaml` and asserted as
   the first script (`node tools/ci/ios-sim-run.ts --check-xcode 26.6`), so a changed image fails in seconds,
   not after a 30-minute build. 26.6 patch releases pass; any other version fails.
3. **Scene support stays off.** CoUSJ builds with the iOS 26 SDK, where the app-delegate lifecycle is the
   default; `enableSceneSupport` is not set (a gate-wiring test fails if `app.config.ts` names it). It is
   revisited when the lane moves to the iOS 27 SDK.
4. **The runner** `tools/ci/ios-sim-run.ts` checks `PrivacyInfo.xcprivacy` at the root of the `.app` before
   anything boots (S0-144; the run fails without it), then, on each device: creates the simulator on the iOS
   26.5 runtime (else the newest installed, named in the log and in the run summary), boots it, reads the text
   size back (`xcrun simctl ui <device> content_size`), installs the `.app`, starts
   `xcrun simctl io <device> recordVideo`, runs the Maestro suite, takes a screenshot and deletes the
   simulator. The devices are iPhone 17 and the small device of 05 §17: iPhone SE (3rd generation) when the
   runtime offers it, else iPhone 16e at the largest text size (`accessibility-extra-extra-extra-large`), which
   the read-back must confirm. Every file is named with the seven-character commit SHA that the About screen
   shows; the first flow, `e2e/maestro/ios-about.yaml` (tag `ios-evidence`), asserts that SHA on screen.
   Maestro is 2.11.0 (ADR 0007), downloaded from its release and refused unless its SHA-256 is the one ADR 0007
   records.
5. **The trigger** `.github/workflows/ios-sim.yml` (job `trigger`) runs by hand (`branch`, `suite`), from the
   weekly run (`workflow_call`, `main`, `ios-evidence`) and on a PR with the `ios-lane` label (when the label
   is added, and on each later push while the PR carries it). `tools/ci/codemagic-trigger.ts` posts
   `{appId, workflowId: "ios-sim-lane", branch, environment.variables.SUITE}` to
   `https://api.codemagic.io/builds` with the token in the `x-auth-token` header (Codemagic's REST API page,
   read on Wed 11 Nov 2026), and writes the build page to the job summary. The job reads the token in the
   `ios-lane` environment, so the token is held only there and never as a repository secret (08 P1.8: build
   credentials only in the protected Environment; 09 §5.12 first wrote a repository secret, and 08 wins). The
   Codemagic app id is the repository variable `CODEMAGIC_APP_ID`.

## Consequences

- No new dependency: the runner and the trigger use Node's own modules; Maestro is ADR 0007's; Codemagic is
  the free service already in 01 §16 (cost $0 within 250 minutes a month, 09 §5.10).
- The student creates the personal Codemagic account, connects the repository, creates the API token and
  stores it as `CODEMAGIC_API_TOKEN` in the `ios-lane` environment (no reviewer, every branch; never as a repository secret), and sets the
  repository variable `CODEMAGIC_APP_ID`. _Amended Thu 24 Dec 2026 (B06):_ the student also creates the variable group `ios_lane` in the Codemagic app (09 §5.5); no run starts without it. Until then the weekly `ios-sim` job fails at the trigger with a
  message that names the missing variable, never a value.
- Unconfirmed until the first real run [I]: the workspace and scheme name `CoUSJE2E`, the build page's URL
  pattern, the device types and runtimes on the Xcode 26.6 image, Java for Maestro on the image, and the cold
  and warm minutes. The first run's log and summary confirm or correct each, in a note of the pull request that records the run.
- Left for later, recorded here: the push trigger of 09 §5.1 (merges touching
  `apps/mobile`, at most once a week since the allowance fell to 250 minutes, 09 §5.1), whose cap needs the time of the last real start; and
  `ios-fallback.yml` (the EAS `e2e` build, `maestro-ios`, `ios-older-runtime`), which needs an Expo account,
  `EXPO_TOKEN` and the EAS CLI (a new dependency with its own ADR).
