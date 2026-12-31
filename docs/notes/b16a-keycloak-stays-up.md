# b16a-keycloak-stays-up

Every staging deploy recreated Keycloak, because its realm file was mounted from inside the release folder: sign-in was down for about 90 seconds each time. The host scripts now mount a copy named by its content, outside the releases.

## CHANGELOG

### Fixed

- B16a: a staging deploy no longer recreates Keycloak when its image, settings and realm file are unchanged.

## AI-USAGE

| Date            | Step | What was done                                                     |
| --------------- | ---- | ----------------------------------------------------------------- |
| Sun 27 Dec 2026 | B16a | Cloud thread (Claude Sonnet): found the cause and fixed the path. |
