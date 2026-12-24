## CHANGELOG

### Fixed

- B06: the iOS lane's build gets the two public values the app needs to start (fictitious ones), and its first flow opens About from the Welcome screen, which a signed-out start now allows.

## AI-USAGE

| Date            | Step | What was done                                                                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B06  | Found why the iOS lane never had a run (it was never started) and fixed what would have failed the first one. No Codemagic run made. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                             |     |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Wed 23 Dec 2026 | B06 | Decided by Claude (technical, easy to undo). A signed-out visitor may open About (version, build, commit, environment; no personal data), so the first iOS flow keeps its check of the commit on screen and needs no server and no secret. The other ways checked less or needed staging values. `launch.yaml` (Android, issue #184) is not changed. |     |
