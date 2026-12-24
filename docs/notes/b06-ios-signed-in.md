# b06-ios-signed-in

The iOS lane has a second suite for after the About page: sign in, map, search and a trip page.

## CHANGELOG

### Added

- B06: the iOS lane's `ios-signed-in` suite (DS-12): sign in, map, search and a trip page, in a Codemagic workflow of
  its own that takes the group `ios_lane` and stops at its first step while something it needs is missing.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Thu 24 Dec 2026 | B06  | Cloud thread (Claude Sonnet): the signed-in suite, its variable check and its tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                |     |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B06 | Decided by Claude (technical). The signed-in flows have their own tag and Codemagic workflow, so the About run and the weekly run keep their own build; both workflows take the group `ios_lane`. A read-only trip page stands for find-01, which sends a seat request. |     |
| Thu 24 Dec 2026 | B06 | Decided by Claude (technical). The signed-in run builds the staging app, not the e2e one: staging already allows `cousj-staging://auth/callback`, so no sign-in setting changes. It signs ad hoc, for the Keychain, and uses one simulator until a first run passes.    |     |
