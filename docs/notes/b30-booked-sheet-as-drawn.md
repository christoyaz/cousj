# B30 — list I of issue 1418: the booked passenger's trip sheet as its half board draws it

Look only. The day and the campus stay at every height, the message button has its icon, and Open trip day and Cancel my
seat have a 36 dp disc and an inset line. At half the sheet is as tall as those rows need, so Cancel my seat is no longer
behind the bar at normal text size. The prospect's and the requester's sheets are unchanged. Not seen on a device.

## CHANGELOG

### Changed

- The booked trip's sheet says its day and campus at every height and shows Cancel my seat at half.

## AI-USAGE

| Date           | Step | What                                                                                   |
| -------------- | ---- | -------------------------------------------------------------------------------------- |
| Sat 2 Jan 2027 | B30  | Cloud thread (Claude Opus): list I's booked trip sheet, and the shared 36 dp row disc. |

## decisions-log

| Date           | Id  | Decision                                                                                                                                                                                                                                           | Recorded in full |
| -------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 2 Jan 2027 | B30 | Decided by the PC manager (issue 1418 list I), built by Claude: a booked passenger's sheet keeps its title line at every height. It corrects the row of 28 Dec 2026 (peek only, as the boards draw it), which still holds before a seat is booked. | design 05 M26    |
| Sat 2 Jan 2027 | B30 | Decided by Claude (technical): a screen can ask the three-height sheet for room under the peek at half (`halfRoom`), so the half passes mid-screen when the peek is tall, as M26's Android half board does (its sheet covers 65 %).                | design 05 M26    |
