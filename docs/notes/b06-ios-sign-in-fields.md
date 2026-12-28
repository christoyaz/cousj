# b06-ios-sign-in-fields

The iPhone sign-in flow leaves the username field, and checks the username did not take the next keys, before it types the password (issue #74, B06). A tag runs that flow alone.

## CHANGELOG

### Fixed

- B06: on iPhone the sign-in flow no longer types the password into the username field under the keyboard, and stops before the password if the field did not change.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B06  | Cloud thread (Claude Sonnet): run 2's pictures showed the password typed after the username; the flow now checks the field before it types it. |
