# b05b-android-medium

Every medium-weight (500) text was drawn regular on Android (issue 1418, system-1). Android now draws weight 500
as the medium family (`sans-serif-medium` at weight 'normal') in `AppText`, the Paper theme's variants, the legal
pages' bold and the avatar initials; badges follow `AppText`. iOS is unchanged. Not yet seen on a phone.

## CHANGELOG

### Fixed

- B05b: on Android, medium-weight text (tab labels, buttons, names, headers, chips) is drawn medium, not regular.

## AI-USAGE

| Date            | Step | What was done                                                               |
| --------------- | ---- | --------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B05b | Cloud thread (Claude Sonnet): the Android medium weight (system-1), tested. |
