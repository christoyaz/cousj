# b55-deps-deepmerge

The G-Q dependency pass (B55): the one accepted advisory in the eas-cli lockfile (GitHub alert 22, `ts-deepmerge`) is fixed instead of excepted.

## CHANGELOG

### Fixed

- B55: `ts-deepmerge` 8.0.0 in the eas-cli lockfile (an override), which clears GitHub alert 22; its accepted exception file is deleted.

## AI-USAGE

| Date            | Step | What was done                                                                                                  |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B55  | Cloud thread (Claude Sonnet 5.5): ts-deepmerge override 8.0.0 under eas-cli, exception removed, its two tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                | Ref                                   |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Thu 24 Dec 2026 | B55 | Decided by Claude: ts-deepmerge is overridden to 8.0.0 under eas-cli. Only `eas new` imports it and the build never runs that command, so the exception (until 22 Jan 2027) is replaced by the fix; the scan covers the lockfile again. | `docs/adr/0029-eas-cli-in-actions.md` |
