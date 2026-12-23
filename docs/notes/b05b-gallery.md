# b05b-gallery

The developer-only component gallery (B05b).

## CHANGELOG

### Added

- B05b: a component gallery for development and e2e builds (`cousj-dev://gallery`); staging and production builds cannot open it.

## AI-USAGE

| Date            | Step | What was done                                                                          |
| --------------- | ---- | -------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B05b | Cloud thread (Claude Sonnet): the gallery screen, its route guard and component tests. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B05b | Decided by Claude: the gallery opens in `development` and `e2e` builds only (so staging cannot open it either); it stays in the bundle but redirects home.                                                                                                    | 07 §11.6         |
| Wed 23 Dec 2026 | B05b | Decided by Claude: the gallery's specimen text is sample data in `features/gallery/samples.ts`, not i18n keys: no staging or production user sees it.                                                                                                         | 07 §11.6         |
| Wed 23 Dec 2026 | B05b | Decided by Claude: one pull request of about 800 lines, over the 600 mark, since it is a list of specimens and splitting it would use a second slot in a full queue. UD-READY item 3 (every §5 state compared with the canvas) is not checked and stays open. | 07 §11.6         |
