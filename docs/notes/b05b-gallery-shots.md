# b05b-gallery-shots

The Maestro flow that screenshots the developer gallery (B05b). **At font 1.0 two runs passed; at font 2.0 two failed (below).**

First run: 51774587444 (`w360`, font 1.0) failed at the flow's 25-minute limit, on the components page. As the PC
manager read it from `maestro.log`, the looping spinner samples never let the screen settle: one swipe took 2 min
17 s, and the `notVisible` check after it 25 s more. The colours (11 shots) and type (12 shots) pages ran at 4 to 5 s
a shot.

The fix raises no time limit: the flow turns on the gallery's "Hold still" before the components page, which draws
the samples that spin for good (`ActionBar` and `AppButton` loading, `AppProgress`) without their spinner, and each
swipe stops re-checking whether the screen has settled after 500 ms. So **the loading spinners are not in the shots**. The gallery
still animates them by default.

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

Later runs on 25 Dec (commit 66532eee): 51799477394 (`w360`, 1.0) and 51802877055 (`small`, 1.0) passed;
51802868294 and 51802885589, both at font 2.0, failed before the gallery opened: after the bundle loaded, neither
"Continue" nor the welcome button was visible. **The cause is not confirmed.** One guess is that the development
build's first-run menu cuts off its "Continue" button at large text; the run's screenshot would settle it.

Design 07 §11.6 asks for the first four; the last two are the default screen. `w360` is 720 x 1600 at density 320
(360 x 800 dp), set with `adb shell wm`, as `small` is. In each run, the log of
the step "Set the display" should show the override size and density.

## CHANGELOG

### Added

- B05b: a by-hand Maestro flow that screenshots the three pages of the developer gallery, and a 360 dp screen
  profile (`w360`) on the Android lane.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B05b | Cloud thread (Claude Sonnet): the gallery screenshot flow, its pinning test, two test ids and the lane's `w360` profile; after the first run timed out, "Hold still" for the looping samples. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                        | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B05b | Decided by Claude: the gallery flow has only the tag `gallery`, so it runs by hand; its shots are told apart by the run's artifact name; it gets 25 minutes; the lane gains the profile `w360` (720 x 1600, density 320) for 07's 360 dp; the looping samples are held still while shooting, rather than any time limit raised. | 07 §11.6         |

## steps-status

```yaml
steps:
  B05b:
    status: in-progress
    notes: 'gallery and its screenshot flow built, at font 1.0 two runs passed (360 and 320 dp); at font 2.0 both fail before the gallery opens; the lane has a w360 profile for 360 dp'
```
