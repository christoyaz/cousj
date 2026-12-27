# b33-pgtap-no-jobs

A merge-queue run failed on a deadlock in the database tests (27 Dec, run 52096753119: `40P01` on the price tables'
truncate), most likely with one of the database's own scheduled jobs. PR 1288 had paused them for the race tests
only.

## CHANGELOG

### Fixed

- B33: `pnpm db:test` stops the local database's scheduled jobs from launching for the length of the run, so none can
  take a lock in the middle of a test. The jobs stay scheduled and active, and the tests that check them are unchanged.

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B33  | Cloud thread (Claude Sonnet): paused the job launcher for the pgTAP run, proven with a 1s job. |
