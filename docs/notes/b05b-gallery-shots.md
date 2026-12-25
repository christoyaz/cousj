# b05b-gallery-shots

The Maestro flow that screenshots the developer gallery (B05b). **It has not run on an emulator or a phone.**

To run it by hand once landed: Actions, `android-e2e`, with `suite` = `gallery`, `api-level` = `34`,
`orientation` = `portrait`, `dark-mode` = off, and:

| Setting           | `profile` | `font-scale` | Artifact of the shots                       |
| ----------------- | --------- | ------------ | ------------------------------------------- |
| 360 dp, 1.0       | `w360`    | `1.0`        | `android-e2e-34-w360-portrait-light-1.0-1`  |
| 360 dp, 2.0       | `w360`    | `2.0`        | `android-e2e-34-w360-portrait-light-2.0-1`  |
| 320 dp, 1.0       | `small`   | `1.0`        | `android-e2e-34-small-portrait-light-1.0-1` |
| 320 dp, 2.0       | `small`   | `2.0`        | `android-e2e-34-small-portrait-light-2.0-1` |
| about 411 dp, 1.0 | (empty)   | `1.0`        | `android-e2e-34-full-portrait-light-1.0-1`  |
| about 411 dp, 2.0 | (empty)   | `2.0`        | `android-e2e-34-full-portrait-light-2.0-1`  |

Design 07 §11.6 asks for the first four; the last two are the default screen. `w360` is 720 x 1600 at density 320
(360 x 800 dp), set with `adb shell wm`, as `small` is. Neither has been seen on an emulator: in each run, the log of
the step "Set the display" should show the override size and density.

## CHANGELOG

### Added

- B05b: a by-hand Maestro flow that screenshots the three pages of the developer gallery, and a 360 dp screen
  profile (`w360`) on the Android lane (neither run yet).

## AI-USAGE

| Date            | Step | What was done                                                                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Fri 25 Dec 2026 | B05b | Cloud thread (Claude Sonnet): the gallery screenshot flow, its pinning test, two test ids and the lane's `w360` profile; no run yet. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                  | Recorded in full |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B05b | Decided by Claude: the gallery flow has only the tag `gallery`, so it runs by hand; its shots are told apart by the run's artifact name; it gets 25 minutes; the lane gains the profile `w360` (720 x 1600, density 320) for 07's 360 dp. | 07 §11.6         |

## steps-status

```yaml
steps:
  B05b:
    status: in-progress
    notes: 'gallery and its screenshot flow built, the flow not run at any width; the lane has a w360 profile for 360 dp'
```
