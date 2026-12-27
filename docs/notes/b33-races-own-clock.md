# b33-races-own-clock

A merge-queue run failed on the deletion race (27 Dec, run 52067443321): the database's own `complete-deletions` job
ran at 06:20:00 in the middle of the case.

## CHANGELOG

### Fixed

- B33: the race tests pause the database's scheduled jobs for their own length, so none can act in the middle of a case.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B33  | Cloud thread (Claude Sonnet): found why the deletion race failed in CI and isolated the races. |
