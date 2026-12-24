# b24-about-you-again

First run's About you is asked again while faculty or campus is missing (02 S0-124b).

## CHANGELOG

### Fixed

- A member who closed the app on "About you" is asked for faculty and campus again on Home.

## AI-USAGE

| Date            | Step | What was done                                                                           |
| --------------- | ---- | --------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B24  | Cloud thread (Claude Sonnet): About you asked again while faculty or campus is missing. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Wed 23 Dec 2026 | B24 | Decided by Claude: Home, not the boot gate, sends the member back to About you: no new server field, and a profile that cannot be read blocks nothing. It asks only while Home is in front, once, and only when there are faculties to choose (none are seeded yet, so it stays quiet until they are). Edit profile still offers None for the faculty, which S0-124b says it should not: left as built. | this note        |
