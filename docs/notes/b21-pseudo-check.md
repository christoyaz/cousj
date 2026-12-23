## CHANGELOG

### Added

- `pnpm pseudo:check` reports, per screen, texts written in the source instead of the catalogue, i18n keys shown as text, and labels on a line limit that a longer language may cut (B21).

## AI-USAGE

| Date            | Step | What                                                                                                            |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B21  | Pseudo-language check as a local command: it reads what the phone and console tests render. No workflow change. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |     |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| Wed 23 Dec 2026 | B21 | Decided by Claude (technical, easy to undo). The check reads the texts the existing screen tests render, in English, so the tests stay as they are and it covers the states they reach. Not caught: one lower-case word, a text built with a value inside it, a JSX entity such as `&apos;`, a missing key that a test also holds, and a key no catalogue key shares a first part with (`i18n:check` covers literal keys). Rendering in the pseudo-locale would break the queries by English name after the first screen. It gets the longer text from `pseudoLocalize` for each label on a line limit, and does not measure a layout: a device or a browser still has to (05 §19.1). The weekly job is not built. |     |
