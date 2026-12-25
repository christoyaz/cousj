# b26-about-lines

About's last two lines (M66b): the authors and the use of AI.

## CHANGELOG

### Added

- B26: About says that AI helped build the app, and names the authors when the build is given them
  (`EXPO_PUBLIC_AUTHORS`).

## AI-USAGE

| Date            | Step | What was done                                                                                |
| --------------- | ---- | -------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B26  | Cloud agent (Claude Sonnet 5.6): the AI-use line and the authors line on About, tests first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                     | Recorded in full |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Fri 25 Dec 2026 | B26 | Decided by Claude (product): About's authors line reads "Made by <names>", with the names from the build value `EXPO_PUBLIC_AUTHORS`, so the public repository holds none; without the value there is no line. The AI-use line is fixed text that says what `docs/AI-USAGE.md` records. The full USJ logo still waits for USJ's files (B-3). | This note        |
