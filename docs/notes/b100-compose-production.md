# b100-compose-production

`compose-smoke` now installs the production compose too: after the staging run it removes the stack, checks that preflight refuses `idp-dev`, `mockwallet` and `waf`, then runs `deploy.sh` (with `smoke.sh`) in production mode with a made-up Azure client.

## CHANGELOG

### Added

- B100: the weekly compose smoke test also installs the stack in production mode.

## AI-USAGE

| Date            | Step | What was done                                            |
| --------------- | ---- | -------------------------------------------------------- |
| Sun 27 Dec 2026 | B100 | Cloud thread (Claude Sonnet): the production-mode smoke. |
