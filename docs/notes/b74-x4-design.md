# b74-x4-design

X4's design pass, written after most of B75 and part of B76 were built on branches. Documents only.

## CHANGELOG

### Changed

- B74: design pass for ratings and reliability (X4): what differs from the design, what is missing, and the build
  parts.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B74  | Cloud thread (Claude Sonnet): X4 design pass against the built branches; critique by Opus. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                          | Recorded in full                  |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Thu 24 Dec 2026 | B74 | Decided by Claude (technical). Others' counts and averages come from one private helper added to each read model; Home's rating line reads `list_pending_ratings`, so `get_home` does not change. | docs/design/extras/B74-ratings.md |
