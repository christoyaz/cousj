# b105-licence-bundles

The licence check's copyleft ban now reaches what the apps ship through workspace packages (B105).

## CHANGELOG

### Fixed

- B105: the licence check now counts the production dependencies of the workspace packages the app and the console depend on (such as `@supabase/supabase-js`) as shipped, so the GPL, AGPL and LGPL ban covers them.

## AI-USAGE

| Date            | Step | What was done                                                                              |
| --------------- | ---- | ------------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B105 | Cloud thread (Claude Sonnet): the licence check follows workspace dependencies, and tests. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                                                                                                                                                           | Recorded in full |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B105 | Decided by Claude: "shipped in the app or the console" (design 09 A3) means the production, optional and peer dependencies of each app and of every workspace package it depends on, transitively. A stricter reading of the check, never a looser one. A path dependency that is no workspace, or a peer the production listing would leave out, fails the check. | This note        |
