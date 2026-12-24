# b02a-migration-replaces

A migration that re-creates a function names the version it copied, and the order check refuses a stale one (B02a).

## CHANGELOG

### Added

- B02a: a database change that rebuilds a function from an older copy of it is now refused before it can be merged.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B02a | Cloud thread (Claude Sonnet): the `-- replaces:` line and its check inside migrations-order, after a main scan. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                                                                                                             | Recorded in full              |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Thu 24 Dec 2026 | B02a | The student (through the PC manager): a migration that re-creates a function names the version it copied, and the check is red when that is not the newest. Built by Claude: by name without arguments, exempt up to 20261225302000. | supabase/migrations/README.md |
