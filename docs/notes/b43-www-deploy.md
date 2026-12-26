## CHANGELOG

### Added

- B43: the public pages reach the host. After the smoke test, `deploy.sh` copies the release's `www/` into Caddy's www folder on staging, keeps the previous pages for a rollback and puts them back when the deploy fails later. It copies nothing in production, nothing for a release without `www/`, and nothing when the database's latest published privacy notice or charter is not the version a page names (each page now carries a `cousj-legal-version` line, written by `pnpm www:gen`). A release whose `www/` holds a file other than the three pages and the style sheet, or a link, is refused. The www site sends a strict content policy: nothing may load but its own style sheet.

## AI-USAGE

| Date            | Step | What was done                                                                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Built the deploy step for the public pages and the www content policy, test first (red: no version line, no policy, no install on staging). |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Ref |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B43 | Decided by Claude (technical). The pages are installed on staging only, following the migration rule that publishes the demo texts there, so a production host answers 404 until it has its own texts. A page whose version is not the database's latest is left out, with the reason in the log, rather than failing the deploy: a text published on the console must not block releases, and the old page stays. A file other than the three pages and the style sheet, or a link, refuses the release. |     |
