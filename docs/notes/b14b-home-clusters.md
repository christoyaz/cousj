# b14b-home-clusters

Home's campus pins that would overlap become one cluster pin with a count and a chip (design 07 §6.4 item 5).

## CHANGELOG

### Added

- B14b: close campuses on Home's map merge into one pin that names them; a tap on it zooms in.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B14b | Cloud thread (Claude Sonnet): the campus clusters on Home, test first. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                 | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B14b | Claude decided: the cluster's count is map text on a pin with no glyph, not one image per number, so any number of campuses works; a tap on a cluster zooms to the level where it splits (as built Fri 25 Dec 2026). The chip's count is not bold separately from codes. | 07 §6.4          |
