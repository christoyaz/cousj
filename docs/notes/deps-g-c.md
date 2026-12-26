# deps-g-c

The patch-only dependency pass before the Core gate (B48); record in `evidence/deps/g-c.md`.

## CHANGELOG

### Changed

- B48: patch updates of the direct dependencies listed in the record before the Core gate (`evidence/deps/g-c.md`).

## AI-USAGE

| Date            | Step | What was done                                                       |
| --------------- | ---- | ------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B48  | Cloud session (Claude Sonnet): the dependency pass before gate G-C. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                  | Recorded in full     |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Sat 26 Dec 2026 | deps | Decided by Claude: with the freeze 5 days away, the G-C pass takes patch updates only, none of Expo SDK 57's set. The GHSA-87mf-gv2c-c62c exception stays until 22 Jan 2027: no eas-cli release fixes it. | evidence/deps/g-c.md |
