# b26-edit-profile-campus

Edit profile (design 05 M44) gains the home campus, the offline state and the hints on its locked fields.

Known gap, as on About you: a campus the member holds that has since closed shows with no chip checked. It is kept
unless they choose another.

## CHANGELOG

### Added

- B26: Edit profile lets a member change their campus, shows when the phone is offline, and tells screen readers
  that the name and e-mail are locked to the USJ account.

## AI-USAGE

| Date            | Step | What was done                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B26  | Cloud thread (Claude Sonnet): campus, offline state and locked-field hints on Edit profile. |

## decisions-log

| Date            | Id  | Decision                                                                                                                             | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Thu 24 Dec 2026 | B26 | Decided by Claude: the campus on Edit profile is a group of radio chips, as the faculty is (`src/ui` has no dropdown), with no None. | this note        |
