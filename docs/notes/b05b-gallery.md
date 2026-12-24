# b05b-gallery

The developer-only component gallery (B05b).

## CHANGELOG

### Added

- B05b: a component gallery (its first half) for development and e2e builds (`cousj-dev://gallery`); staging and production builds cannot open it.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B05b | Cloud thread (Claude Sonnet): the gallery screen, its route guard and component tests. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                       | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Wed 23 Dec 2026 | B05b | Decided by Claude: the gallery opens in `development` and `e2e` builds only (so staging cannot open it either); it stays in the bundle but redirects home.                                                                     | 07 §11.6         |
| Wed 23 Dec 2026 | B05b | Decided by Claude: the gallery's specimen text is sample data in `features/gallery/samples.ts`, not i18n keys: no staging or production user sees it.                                                                          | 07 §11.6         |
| Thu 24 Dec 2026 | B05b | Decided by Claude: the gallery lands in two parts to stay near 600 lines; part 1 holds the screen and the components from ActionBar to ConfirmSheet, part 2 the rest and the every-component test. UD-READY item 3 stays open. | 07 §11.6         |
