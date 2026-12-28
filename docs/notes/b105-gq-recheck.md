# B105: the core quality gate re-checked

## CHANGELOG

### Changed

- The core quality gate page (G-Q) was checked again against `main` and the runs since 26 Dec. Four of the brief's lines are now proven on the Android emulator; the gate is still not passed. G-C line 5a now says which Core flows have passed, and the gate pages say no gate tag is made.

## AI-USAGE

| Date       | Step | What was done                                                                 |
| ---------- | ---- | ----------------------------------------------------------------------------- |
| 2026-12-28 | B105 | Re-checked each line of the quality gate against runs and files, with Claude. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                      | Recorded in full    |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Mon 28 Dec 2026 | B105 | Gate sign-off is the student's recorded yes: only `rc.1` and `v1.0.0` are ever tagged (the project owner's rule of Tue 15 Dec 2026), so no gate tag such as `v0.3.0` is made. | `docs/gates/G-Q.md` |
