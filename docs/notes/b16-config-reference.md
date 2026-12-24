## CHANGELOG

### Added

- B16: the configuration reference now lists more than the `.env.example` variables. `docs/generated/config-reference.md` also holds the database settings `deploy.sh` sets and where each value comes from, the compose profiles with their services and whether preflight refuses them in production, every Caddyfile variable with the files that read it, and the EAS build profiles. All of it is read from the files themselves by `pnpm docs:gen`, so a new setting, profile or variable appears without anyone editing the reference, and the docs check turns red when the file and its sources disagree. No secret and no host value is listed. Not yet in it, and said so on the page: the `app_settings` defaults, the `features.*` defaults by phase, the EAS identifiers, and who changes each entry and its rotation runbook.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                       |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B16  | Extended the configuration reference generator with the GUCs, compose profiles, Caddyfile variables and EAS profiles, test first (red: no readers). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Ref |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B16 | Decided by Claude (technical). The reference is built by small readers of the real files (deploy.sh, preflight.sh, the compose file, the Caddy files, eas.json), not by a hand-kept list; each reader is held to its file by a second, cruder count in a test (the settings statements of deploy.sh, the services of the compose file, the `{$NAME}` variables of the Caddy files), and the compose file must give every service a profile. The `app_settings` defaults, the `features.*` defaults and the EAS identifiers are not in this change and stay a later part of the reference. |     |
