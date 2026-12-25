# b05b-gallery-shots

The Maestro flow that screenshots the developer gallery (B05b). **It has not run on an emulator or a phone.**

To run it by hand once landed: Actions, `android-e2e`, with `suite` = `gallery`, `api-level` = `34`,
`orientation` = `portrait`, `dark-mode` = off, and:

| Setting           | `profile` | `font-scale` | Artifact of the shots                       |
| ----------------- | --------- | ------------ | ------------------------------------------- |
| about 411 dp, 1.0 | (empty)   | `1.0`        | `android-e2e-34-full-portrait-light-1.0-1`  |
| about 411 dp, 2.0 | (empty)   | `2.0`        | `android-e2e-34-full-portrait-light-2.0-1`  |
| 320 dp, 1.0       | `small`   | `1.0`        | `android-e2e-34-small-portrait-light-1.0-1` |
| 320 dp, 2.0       | `small`   | `2.0`        | `android-e2e-34-small-portrait-light-2.0-1` |

The 360 dp width of design 07 §11.6 cannot be made with these inputs.

## CHANGELOG

### Added

- B05b: a by-hand Maestro flow that screenshots the three pages of the developer gallery (not yet run).

## AI-USAGE

| Date            | Step | What was done                                                                                             |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B05b | Cloud thread (Claude Sonnet): the gallery screenshot flow, its pinning test and two test ids; no run yet. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                 | Recorded in full |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B05b | Decided by Claude: the gallery flow has only the tag `gallery`, so it runs by hand; its shots are told apart by the run's artifact name; it gets 25 minutes; 360 dp waits, since no lane input makes it. | 07 §11.6         |

## steps-status

```yaml
steps:
  B05b:
    status: in-progress
    notes: 'gallery and its screenshot flow built, the flow not run; 360 dp shots not possible with the lane inputs'
```
