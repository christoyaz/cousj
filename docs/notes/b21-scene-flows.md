# b21-scene-flows

B21: phone flows for the demo steps that had none: boarding by code (DS-07), a CSH search on a Wednesday (DS-06),
the first run (DS-01), a time change (DS-09), and the privacy pages with an approximate stop (DS-11).

Notes as built:

- None of the five has run on a device or an emulator. Four are tagged `core`, which lengthens the Android run.
- `auth/first-run` needs published legal texts, which the bare local and CI stack has not, so it is not `core`.
- Once the selector check is on `main`, `CSH Humanities` needs an entry in its allow list (seed data), and the CSH
  flow's title assert then names it.

## CHANGELOG

### Added

- Phone flows for boarding by code, the second campus, the first run, a time change and the privacy pages.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): five Maestro flows for uncovered scenes. |
