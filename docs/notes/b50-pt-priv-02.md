# b50-pt-priv-02

B50: PT-PRIV-02 no longer says account deletion is not built. A new attack test asks for a demo member's deletion
through the API, runs the deletion job, and searches every column of the app, sign-in and Storage tables, read as text, for what was
the member's. The register row stays partial and says what is left.

## CHANGELOG

### Added

- An end-to-end attack test of account deletion.

## AI-USAGE

| Date            | Step | What was done                                                        |
| --------------- | ---- | -------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B50  | Cloud thread (Claude Sonnet): the account deletion test, PT-PRIV-02. |
