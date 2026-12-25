# b23-production-guard-host

The host part of the production guard (design 02 §14.6): preflight.sh and smoke.sh ask the database.

## CHANGELOG

### Added

- A production host refuses to deploy over, or to pass its smoke test with, a database that holds demo data (B23).
