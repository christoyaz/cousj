# b34-push-text

B34: the lock-screen push says its kind in a title and the trip's day and time in its line (design 05 S0-122, 03 §3.20).

## CHANGELOG

### Added

- B34: a push now has a short title and, for an event about a trip, a line with the trip's day and time in Beirut time ("Trip update" / "Your Mon 07:30 trip has an update"); a message push says whose it is ("From your driver, Mon 07:30 trip") and never its text. No name, place, amount or message text is ever part of it; with no trip or no valid time the line stays the generic one.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B34  | Cloud thread (Claude Sonnet): the claim hands over the trip's time and role, notify-dispatch renders the title and the timed line, with tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Recorded in full               |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Wed 23 Dec 2026 | B34 | Decided by Claude: the title and the timed line are per generic key (the kind), not per event, so the lock screen says no more than the key; only the claim's two values (`trip_at`, `role`) leave the database, never the inbox ctx; `push.message` stays generic with the sender's side only (S0-122b is not applied, S0-160); wallet, account and staff pushes carry no time; a driver's reminder names the trip's departure and a passenger's the pickup ("Pickup in about 15 minutes, Mon 07:30 trip"), since the passenger's reminder runs from the pickup time; a message event finds its trip through its conversation (its ctx holds the conversation id alone); day and time are drawn in Asia/Beirut by the function. | docs/design/03-domain-logic.md |

## steps-status

```yaml
steps:
  B34:
    status: in-progress
    notes: 'parts merged: each push names its Android channel; the T-60 and T-15 reminders; the lock-screen title and the trip day and time; the notification catalogue screens next'
```
