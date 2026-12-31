# List F, part 2b: navigate chooser and edit trip (issue 1418)

## CHANGELOG

### Changed

- The Navigate chooser and Edit trip are drawn closer to their boards: app tiles, the trip day behind the chooser, Start first, one control for this day or every week.

## AI-USAGE

| Date            | Step | What was done                                                            |
| --------------- | ---- | ------------------------------------------------------------------------ |
| Thu 31 Dec 2026 | B38  | Cloud thread (Claude Sonnet): list F part 2b of issue 1418, tests first. |

## decisions-log

| Date            | Decision                                                                                                     | Why                                                                                    | Source |
| --------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------ |
| Thu 31 Dec 2026 | The Navigate chooser uses generic MDI glyphs on 40 dp tiles with the 14 dp tile radius, not the apps' logos. | A company logo needs a licence; the token radius is the tile's.                        |        |
| Thu 31 Dec 2026 | The trip day stays drawn behind the chooser on Android only.                                                 | On iOS a transparent modal covers the sheet host, so the chooser could not be touched. |        |
