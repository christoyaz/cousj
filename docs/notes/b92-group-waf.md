# b92-group-waf

The test firewall passes a group chat line as it passes a 1:1 one. The step's status is set by `b92-group-chat.md`
and unchanged here.

## CHANGELOG

### Fixed

- B92: the test WAF no longer refuses an ordinary group chat line.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Sun 27 Dec 2026 | B92  | Cloud thread (Claude Sonnet): the WAF exclusion for `send_message_to_group`, corpus first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B92 | Decided by Claude: `send_message_to_group`'s `p_body` gets the same scoped CRS exclusion as `send_message`, rule 10115. | 08 §16.6         |
