# b04-eas-node-pins

The first build in Expo failed at install on the image's Node 22.

## CHANGELOG

### Fixed

- B04: every build profile of `eas.json` pins Node 24.24.0 and pnpm 11.28.5, and `pnpm install` no longer fails in a
  copy of the project that has no `.git`.

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B04  | Cloud thread (Claude Sonnet): the Node and pnpm pins for Expo builds, and `prepare` without git. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                | Recorded in full                             |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Sat 26 Dec 2026 | B04 | Decided by Claude: Expo builds take Node 24.24.0 and the pnpm of `packageManager`, named in each profile (no `extends`, which `eas-check` refuses); a pnpm bump changes both, and a test holds them together. `prepare` skips only a project with no `.git` of its own. | design 09 §2.7; `tools/ci/eas-build.test.ts` |
