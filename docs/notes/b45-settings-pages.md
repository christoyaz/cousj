# b45-settings-pages

B45 part 2b-2: the console's Rules (C09) and App settings (C10) pages, over the versioned form of part 2b-1.

## CHANGELOG

### Added

- B45: the console's Rules and App settings pages: every registry key by group, edited together with a diff and one reason, saved with the version each key was read at.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Fri 18 Dec 2026 | B45  | Cloud thread (Claude Sonnet): the Rules and App settings pages, route. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                            | Recorded in full                                 |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Fri 18 Dec 2026 | B45 | Decided by Claude: C10 is for admins only (a moderator is told so and nothing is read); a refused save or a `version_conflict` reads the registry again and shows its message on the page, outside the reason dialog. A sidebar link and the history drawer follow. | apps/console/src/pages/settings/SettingsView.tsx |
