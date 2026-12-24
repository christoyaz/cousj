## CHANGELOG

### Fixed

- B52: the deployment guide now matches the host scripts where four readers' checks found gaps: the order of the host audit and the environment file, the eight hand-typed names, what each failure before and after the pre-deploy dump leaves behind, the restore steps (push cleanup before the deploy, a missing storage folder, the roles file, a rebuilt staging host), the Android build and iOS lane facts, and the map and graph commands.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                                                                                     |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B52  | Fixed the deployment guide (its chapters, the WAF page and the French synthesis) and the installation guide's demo-data chapter after a reader check. Each claimed gap was re-read against the scripts and the workflows before the text changed. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                               | Ref |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B52 | Decided by Claude (docs only). A reader's claimed gap is edited into the guide only after the script, workflow or config it names has been read; one claimed gap (an incomplete audit table in chapter 02) was false and was dropped. Restore steps follow `docs/runbooks/backups.md`. |     |
