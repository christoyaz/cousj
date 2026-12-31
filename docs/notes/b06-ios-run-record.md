# b06-ios-run-record

The signed-in flows on an iPhone 17 simulator, against staging (issue #74, B06). Each of the four signed-in flows has passed on it, but not all four in one run.

- Mon 28 Dec, Codemagic build 6b31c49fe651c8df653c0470, main `cf629970e`, suite `ios-sign-in`: `sign-in` passed (1m 43s). A demo member signed in and reached Home, the first proof past the password.
- Mon 28 Dec, build 6b31cffeb99ecef1f836da7c, main `b81d75b`, suite `ios-signed-in`: `where-to-campus`, `sheet-heights` and `trip-page` passed; `sign-in` failed before any typing, because the sign-in page did not open within 60 s. No new crash report. The likely cause, not proven, is a staging deploy that restarted the server of that page at that time.

This is a simulator, not a phone. The results are the PC manager's, on issue #74; this thread did not see the run's pictures, so the flow's note that the keyboard bar's button names are unseen stays.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B06  | Cloud thread (Claude Sonnet): recorded the first signed-in iPhone simulator runs (issue #74). |
