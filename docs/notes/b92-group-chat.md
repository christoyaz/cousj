# b92-group-chat

B92 part 1: the trip's group chat, database only.

## CHANGELOG

### Added

- B92: the database of the trip group chat (the roster and its access), behind `features.group_chat`, off.

## AI-USAGE

| Date            | Step | What was done                                                                                                |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B92  | Cloud thread (Claude Sonnet): group chat part 1, database only (roster trigger, access, export), test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                             | Recorded in full    |
| --------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Sat 26 Dec 2026 | B92 | Decided by Claude: a group row has a null `driver_id` too; the driver is a roster row, so no function that finds a thread by person or booking can pick up a group.                                  | 02 §6.5.1, as built |
| Sat 26 Dec 2026 | B92 | Decided by Claude: an existing group's roster is kept true even with the flag off again; the flag only stops new groups (and part 2's RPCs). A contested seat counts as it stood before the contest. | 02 §6.5.1, as built |
| Sat 26 Dec 2026 | B92 | Decided by Claude: until part 2 adds the block and join filters, no group message is readable, and the 1:1 RPCs answer `not_found` for a group.                                                      | 02 §6.5.1, as built |

## steps-status

```yaml
steps:
  B92:
    status: in-progress
    notes: 'part 1 (database) built; part 2 (send, list, read, broadcasts, block filtering) and part 3 (M71) to do'
```
