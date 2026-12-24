# b21-maestro-selectors

B21: a static check that every id and text a Maestro flow looks for still exists, so a renamed string is found
before an 80-minute phone run.

Notes as built:

- `tools/checks/maestro-selectors.ts` (run by `pnpm test`, or `node tools/checks/maestro-selectors.ts`): ids against
  literals written where an id is (an attribute, property or binding named like one), texts against `packages/i18n/en.json`. It does not check the
  value of an enum inside a templated id. It proves a selector
  can exist, not that it is on screen at that step.
- `tools/checks/maestro-selectors.allow.ts`: what the app does not hold (Android, Keycloak, the seed), each with a
  reason; an entry nothing needs fails.

## CHANGELOG

### Added

- A check that fails when a phone flow looks for an id or a text the app no longer has.

## AI-USAGE

| Date            | Step | What was done                                                     |
| --------------- | ---- | ----------------------------------------------------------------- |
| Thu 24 Dec 2026 | B21  | Cloud thread (Claude Sonnet): the Maestro selector check, tested. |
