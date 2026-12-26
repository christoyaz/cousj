# b03a-splinter-cache

`pnpm db:advisors` failed three times in two days because `splinter.sql` answered HTTP 503, each time after every
real check had passed.

## CHANGELOG

### Fixed

- B03a: CI keeps the pinned `splinter.sql` between runs and waits longer between download tries, so an outage of its host no longer fails a run that has the file.

## AI-USAGE

| Date            | Step | What was done                                                                                                   |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B03a | Cloud thread (Claude Sonnet): cached the pinned splinter.sql in the db job, checked on every use; longer waits. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                     | Recorded in full |
| --------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | S-B03a | The `db` job caches `splinter.sql` under its pinned commit and SHA-256 (restored by every run, saved on main only), and a miss is tried 3 times, 30 and 90 s apart. The SHA-256 check and the three-try limit are unchanged. | design 09 §4.14  |
