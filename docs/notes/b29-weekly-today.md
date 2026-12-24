# b29-weekly-today

A weekly trip for today's weekday is no longer refused by the 30-minute lead (B29).

## CHANGELOG

### Fixed

- B29: a driver can set up a weekly trip on today's weekday even when today's time is too close; it starts the next week.

## AI-USAGE

| Date            | Step | What was done                                                   |
| --------------- | ---- | --------------------------------------------------------------- |
| Thu 24 Dec 2026 | B29  | Cloud thread (Claude Sonnet): the lead on a weekly trip's form. |

## decisions-log

| Date            | Id            | Decision                                                                                                                                   | Recorded in full |
| --------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B29-WEEKLYDAY | The phone applies the publish lead to one-off trips only. A weekly trip inside it starts a week later, and the review page shows that day. | design 03 §3.2   |
