# b102-a11y-wrap

Rows that cut their words at very large text (B102, from the B21 line-limit list).

## CHANGELOG

### Fixed

- B102: at very large text, list rows and inbox rows wrap in full instead of being cut, and a chat row's name takes
  a second line.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B102 | Cloud thread (Claude Sonnet): sorted the line-limit labels, failing tests, the wrap. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                         | Recorded in full |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B102 | Decided by Claude (the coordinator asked for the wrap): list row titles and inbox rows wrap in full, a chat row's name takes two lines. Names and places on cards keep two lines, message previews one, until the phone session. | 07 §3.3          |
