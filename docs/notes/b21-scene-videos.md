# b21-scene-videos

The Android run keeps a video of each passing flow by demo scene, so each scene has a green clip to fall back on.

Notes as built:

- `tools/ci/maestro-run.ts` copies a passing attempt's recording to `out/scenes/<DS-xx>/`; the workflow uploads that
  folder as `android-scenes-<part>` for 90 days, the longest GitHub allows. The full reports stay 7 days.
- DS-10's flows are not tagged `core`: run the suite `scene:DS-10` for its clips.
- The artifacts are public with the repository. The run holds only the local stack with the seed's fictitious
  people, and the flows show no token and no real address; the persona password is masked on screen and is already
  public in the workflow. No clip has been watched yet: watch each one before it is used.
- `find/search-request` carries the DS-06 tag but searches CST, so its clip in `DS-06/` is not the CSH search;
  `find/csh-wednesday` (its own branch) is.
- A later run adds its own artifact; nothing merges them, so take the newest green one of a scene.

## CHANGELOG

### Added

- The Android run keeps the videos of the passing demo scenes for 90 days.

## AI-USAGE

| Date            | Step | What was done                                                    |
| --------------- | ---- | ---------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): keep a green video per demo scene. |
