# b21-maestro-auth-privacy-flows

The Maestro flows `auth-02`, `auth-03`, `priv-02` and `a11y-02` (design 05 §19.2).

## CHANGELOG

### Added

- B21: the Maestro flows `auth-02` (a refused account), `auth-03` (sign out and sign in as another member), `priv-02` (the data export up to "Your file is ready") and `a11y-02` (core screens in landscape) (the workspace already lists `privacy/`). They are written from the screens on main and have not run on a device or an emulator. `auth-02`, `auth-03` and `priv-02` are tagged `core` for the Android lane; `a11y-02` is not yet, as its pin picker step may need a scroll in landscape. `common/reset-browser.yaml` is still in the folder, but no flow calls it. Left out: `priv-03` (the app has no account-deletion page yet) and, in `priv-02`, the share sheet.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro phone flows auth-02, auth-03, priv-02, a11y-02. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                      | Recorded in full                |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Wed 23 Dec 2026 | B21 | Decided by Claude: `priv-02` stops at the ready file. The app hands the downloaded file to the system's share sheet (PR 814), which is the phone's own and was not tried on a device. `priv-03` waits for the deletion page (M61; the privacy centre's row leads to nothing). | e2e/maestro/privacy/export.yaml |
