# B30 — the Welcome page at large text

From the PC manager's run at 200 % text (run 52305691154): the core flows stopped on the first page. Not seen on a
device since the fix.

## CHANGELOG

### Fixed

- Welcome at large text: the headline no longer breaks inside a word, and no room is kept above the logo once the
  page does not fit.

## AI-USAGE

| Date            | Step | What                                                              |
| --------------- | ---- | ----------------------------------------------------------------- |
| Mon 28 Dec 2026 | B30  | Cloud thread (Claude Sonnet, Opus review): Welcome at 200 % text. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                               | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Mon 28 Dec 2026 | B30 | The Welcome headline grows with the phone's text size only while its longest word fits the column (a new capped place: 07 §3.3 lists caps of 1.5 only), worked out from the width at 0.65 em a letter. | This row         |
