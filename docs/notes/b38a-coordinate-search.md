# b38a-coordinate-search

B38a, the carried coordinate search. The local log test now also searches the database (the app, sign-in, broadcast,
Storage, outbound-call and job schemas) for the trip's live position to four decimals, and the audit log for any
coordinate. Container logs were already searched.
The route server's and the proxy's logs exist on staging only; the nightly `log-grep` reads them with every other
container, once it is switched on (`docs/runbooks/log-scan.md`). Its real logs were not read here.

## CHANGELOG

### Added

- B38a: the log test also searches the database tables and the audit log for coordinates.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B38a | Cloud thread (Claude Sonnet): the coordinate search over the local database. |
