# b21-maestro-auth-privacy-flows

The Maestro flows `auth-02`, `auth-03`, `priv-02` and `a11y-02` (design 05 §19.2).

## CHANGELOG

### Added

- B21: the Maestro flows `auth-02` (a refused account), `auth-03` (sign out and sign in as another member), `priv-02` (the data export up to "Your file is ready") and `a11y-02` (core screens in landscape), and `privacy/` in the workspace `config.yaml`. They are written from the screens on main and have not run on a device or an emulator. `auth-02`, `priv-02` and `a11y-02` are tagged `core` for the Android lane; `auth-03` is not, as it is expected to fail on Keycloak outside the e2e build until the app's Sign out ends the provider session. `common/reset-browser.yaml` is still in the folder, but no flow calls it. Left out: `priv-03` (the app has no account-deletion page yet) and, in `priv-02`, the share sheet.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flows auth-02, auth-03, priv-02, a11y-02. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                               | Recorded in full                |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude: `priv-02` stops at the ready file. The app opens the signed link with the phone (no share sheet, unlike the design's row), and nothing after the tap proves the link works. `priv-03` waits for the deletion page (M61; the privacy centre's row leads to nothing). | e2e/maestro/privacy/export.yaml |
