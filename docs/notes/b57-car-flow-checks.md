# B57 — e1-01: the crash after Save, and step checks

The first emulator run (52250511279) failed after Save: the app crashed with "View already has a parent". A row that
dimmed only while off moved its text between native views as the page left. The flow also checks each form step now.

## AI-USAGE

| Date            | Step | What                                                                    |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B57  | Cloud thread (Claude Sonnet, Opus review): step checks in the car flow. |

## CHANGELOG

### Fixed

- The app no longer crashes on Android after Save on the car form: a row that greys out keeps its place (B57; not yet run on an emulator).
