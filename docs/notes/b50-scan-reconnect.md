# b50-scan-reconnect

The web scan failed at its API scan (run 52137300184): a scanner runs for minutes with the process blocked, and the next request went out on a connection the server had closed. That request is now tried once more.

## CHANGELOG

### Fixed

- B50: the web scan no longer fails on a connection that closed while a scanner ran.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B50  | Cloud thread (Claude Sonnet): reproduced the failed web scan and fixed it. |
