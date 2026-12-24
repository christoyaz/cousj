# b40-moderation-scope

Two limits on what staff read about a report (B40), from the deep check of the merged moderation code.

## CHANGELOG

### Security

- B40: a message report filed without the reporter's yes shares the reported message only, and a report's audit trail and detail no longer give the decision or reason that also closed a report its reader is a party to.
- B40: until "Remove message" on evidence is built, the console has no button to remove a message whose reporter did not share the conversation (the server call allows it); it is owed before the app can report a message.

## AI-USAGE

| Date            | Step | What was done                                                                   |
| --------------- | ---- | ------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B40  | Cloud thread (Claude Sonnet): deep check of moderation, two fixes; Opus critic. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                              |     |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B40 | Decided by Claude: a message report attaches the thread only when its snapshot holds more than the reported message, which happens only with the reporter's yes (03 §3.17). No new column; a yes in a one-message thread reads as a no.               |     |
| Thu 24 Dec 2026 | B40 | Decided by Claude: a report's audit trail leaves out, rather than blanks, a decision that also closed a report the reader is a party to, as the member trail does; a blank actor would read as the system. The reader's own decisions stay (06 R-11). |     |
| Thu 24 Dec 2026 | B40 | Decided by Claude: the detail of such a report also gives no `resolution_reason`. Who holds or held it stays visible: it is not who decided, and the queue needs it.                                                                                  |     |
