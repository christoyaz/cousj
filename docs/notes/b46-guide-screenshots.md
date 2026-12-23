# b46-guide-screenshots

`pnpm docs:screenshots` redoes the administrator guide's ten screenshots from the demo seed with a real sign-in
(design 09 §9.3).

## CHANGELOG

### Added

- B46: `pnpm docs:screenshots` resets the local demo data and takes the administrator guide's screenshots into `docs/ag/img/`. It drops the local database and needs `pnpm dev:up` first.
- B46: the guide's ten screenshots are remade with it, from a real local sign-in and the demo seed, and their captions say so.

## AI-USAGE

| Date            | Step | What was done                                                          |
| --------------- | ---- | ---------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B46  | Cloud thread (Claude Sonnet): the command for the guide's screenshots. |

## decisions-log

| Date            | Id           | Decision                                                                                                                                                         | Recorded in full |
| --------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B46-SHOTS-01 | The guide's screenshots are taken by `pnpm docs:screenshots` on the local stack, not by `docs:gen` or a nightly: they need the stack and change with each reset. | This row         |
