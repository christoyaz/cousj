# b21-font-scale-sign-in

The large-text flow could not reach the sign-in page's password field under the keyboard, and the run's hour ended
before every core flow had run.

## CHANGELOG

### Fixed

- B21: the Android flows scroll to the sign-in password field at large text, and get 80 minutes, so more of the core suite
  can run.

## AI-USAGE

| Date            | Step | What was done                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the sign-in sub-flow scrolls to the password field; a longer flow budget. Not yet run. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                           | Recorded in full                    |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Thu 24 Dec 2026 | B21 | Decided by Claude: the flows' budget goes from 60 to 80 minutes instead of a new flow order. The hour ended after 10 of the flows; the job's limit stays 120 minutes, about 13 of which are setup. | `.github/workflows/android-e2e.yml` |
