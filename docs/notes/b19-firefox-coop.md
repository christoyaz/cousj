# b19-firefox-coop

The console's Firefox tests stop losing the load of the first page (B19; the red nightlies of 23 and 25 Dec 2026).

## CHANGELOG

### Fixed

- B19: the console's Firefox browser tests no longer wait out a page that finished loading: the test browser does not swap process for Caddy's opener policy, and a new spec opens the sign-in page 30 times in fresh pages in every browser.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fri 25 Dec 2026 | B19  | Cloud thread (Claude Sonnet): traced the Firefox page-load hang in CI to the COOP header with a temporary probe (branch step/b19-firefox-load), then the Firefox preference and a spec. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full                  |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Fri 25 Dec 2026 | B19 | Decided by Claude, and sent to the student because it may count as weakening a check (the Firefox tests no longer run Firefox's own COOP isolation: process swap, window.opener severing, popup isolation; nothing tests those today): in Playwright's Firefox the first navigation to a page with Cross-Origin-Opener-Policy same-origin sometimes never settles (CI probe: 27 of 150 fail on the tablet size, 6 on desktop, 0 of 150 without the header). The Firefox test projects set browser.tabs.remote.useCrossOriginOpenerPolicy to false; Caddy keeps sending the header and the header spec still checks it. No retry, no longer timeout, no skipped browser. | apps/console/playwright.config.ts |
