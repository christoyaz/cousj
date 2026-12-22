# maestro-flows-part-3

DS-07 and the accessibility gate: the last two Maestro flows of this batch, `arr-01` and `a11y-01` (design 05 §19.2).

## CHANGELOG

### Added

- B21: the Maestro flows `arr-01` (the driver taps Arrived, confirms an early arrival, and the wrap-up opens; the passenger's side with `ARR_SIDE=passenger` opens the finished trip day by its link) and `a11y-01` (core screens, primary buttons visible and tappable, for a run at font scale 2.0; the publish Next and the Search are checked as visible only), and `arrival/` and `a11y/` in the workspace `config.yaml`. They are written from the screens on main and have not run on a device.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flows arr-01 and a11y-01 and the docs line. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full        |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Tue 22 Dec 2026 | B21 | Decided by Claude: `arr-01` is one file with two sides chosen by `ARR_SIDE` (driver by default), because one Maestro run drives one device and one signed-in persona; the passenger's side is a second run. `a11y-01` does not set the font scale (design 09 sets it from the lane's emulator script, `adb shell settings put system font_scale`), so the same flow is its own baseline at 1.0. Both are UNVERIFIED until a phone or emulator run. | e2e/maestro/config.yaml |
