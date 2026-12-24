# b38-navigate-back-once

B38, M37 (Navigate with). The full Android run of 24 Dec 2026 (flow `tripday/navigate`, run 51538003716) closed the "Navigate with" sheet and ended on Home, not on the trip day it was opened from, as if two pages had been popped. The cause is not proven: the sheet, its Close button, Android's back and a finished hand-over each call `router.back()`, and the library's closing from code can report a dismiss afterwards, but no log shows which second call fired. This is a guard, not a proven cure: `NavigateRoute` now pops one page per visit however many ways out fire (a test presses Close twice and fires the sheet's hardware-back handler and expects one back; it failed with three calls before). It does not cover a system back that bypasses the page's own handler (the navigator's back while a saved app is still opening): that stays open. The next Android run of that flow is the proof. Closing and Android back were also checked with Expo Router's real stack (Home, trip day, Navigate): one back each, to the trip day.

## CHANGELOG

### Fixed

- Navigate: closing "Navigate with" goes back to the trip day, never past it to Home, even when it is closed more than once at the same moment.

## AI-USAGE

| Date            | Step | What was done                                                              |
| --------------- | ---- | -------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B38  | Cloud thread (Claude Sonnet): Navigate closes with one back, guard + test. |
