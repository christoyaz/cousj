# B59 — the reported photo on the console's report page (06 §9.3, X1 flag off)

## CHANGELOG

### Added

- The console's report page shows the photo a report kept and can remove the member's photo (B59; photos switched off).

## AI-USAGE

| Date            | Step | What                                                                              |
| --------------- | ---- | --------------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B59  | Cloud thread (Claude Sonnet, Opus review): the reported photo on the report page. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                        | Recorded in full  |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Mon 28 Dec 2026 | B59 | Decided by Claude: `get-media-url` allows any web origin, without credentials, as PostgREST does; only the token in the header grants anything. | 06 §9.3, as built |
