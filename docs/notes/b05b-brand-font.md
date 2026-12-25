# b05b-brand-font

The brand font on the headlines (B05b).

## CHANGELOG

### Changed

- B05b: the welcome and first-run headlines use Inter ExtraBold, with the phone's own font until it has loaded.

## AI-USAGE

| Date            | Step | What was done                                                                             |
| --------------- | ---- | ----------------------------------------------------------------------------------------- |
| Wed 23 Dec 2026 | B05b | Cloud thread (Claude Sonnet): loaded Inter at start-up with a fallback, ADR 0010 updated. |

## decisions-log

| Date            | Id   | Decision                                                                                                                                 | Recorded in full  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Wed 23 Dec 2026 | B05b | Decided by Claude: Inter is loaded at run time, not embedded by the config plugin, so it needs no new native build and cannot hide text. | ADR 0010; 07 §3.3 |
