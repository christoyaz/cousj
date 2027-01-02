# B26 — list I of issue 1418: list rows, Help and Profile as their boards draw them

Look only. A two-line `ListRow` is 60 dp high instead of 72 (the boards draw 57), a destructive row can ask for its
chevron, Help draws a line under each question and its open answer with the question 56 dp high, and Profile has the line under Edit profile. The boxes that read
the 72 dp token for themselves (chats, inbox, trips and a few others) are unchanged. Not seen on a device.

## CHANGELOG

### Changed

- Settings and Profile rows are closer together, and Help and Profile have the thin lines their boards draw.

## AI-USAGE

| Date           | Step | What                                                                                                                       |
| -------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B26  | Cloud thread (Claude Sonnet, then Opus): Help's lines, then list I's row height, chevron on a red row, Profile's top line. |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                                                             | Recorded in full |
| -------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sat 2 Jan 2027 | B26 | Decided by Claude after issue 1418 list I: `ListRow` draws two lines at 60 dp, the two text lines and 16 dp of padding, where its boards draw 57; it was 72. The token `layout.listRowTwoLine` stays 72 for the rows that read it themselves (chats, inbox, trips and a few others). | design 07 §3.4   |
