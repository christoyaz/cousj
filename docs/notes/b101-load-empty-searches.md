# b101-load-empty-searches

The stepped staging run counts the searches that returned a trip and stops when a whole step returned none. The run of
26 Dec 2026 searched a day with no demo trip and reported 55 good answers.

## CHANGELOG

### Fixed

- B101: the stepped search run prints how many searches returned a trip, and stops when a step returned none, so an
  empty search is no longer reported as a good measure.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B101 | Cloud thread (Claude Sonnet): made the stepped search run count its trips and stop on none. |
