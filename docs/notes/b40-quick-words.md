# b40-quick-words

A report shows a quick message as its words, and the cash category is named as the member chose it.

## CHANGELOG

### Fixed

- B40: the console shows a quick message ("I'm at the pickup") where it showed the stored code (`at_pickup`), in the evidence snapshot and in the full conversation.
- B40: the console's report category reads "Asked for cash or more money", as the app and the demo script say it (it read "Asked for money").

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B40  | Cloud thread (Claude Sonnet): quick messages as words and the category label, tests. |

## decisions-log

| Date            | Id           | Decision                                                                                                                                                                                                                                                                                                                                                   | Recorded in full |
| --------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B40-QUICK-01 | The evidence snapshot keeps only the body, which for a quick reply is its code, so the console words a body that is exactly one of the six codes. A typed message that is exactly a code reads the same way there; the full conversation tells them apart while the thread is kept. A driver's `at_pickup` reads with the passenger's words. No migration. | This row         |
| Thu 24 Dec 2026 | B40-LABEL-01 | The console's cash category reads "Asked for cash or more money" (design 05, the demo script), not the copy draft's "Asked for cash"; the draft is corrected.                                                                                                                                                                                              | This row         |
