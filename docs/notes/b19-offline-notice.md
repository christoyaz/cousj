## CHANGELOG

### Fixed

- B19: the console says so when the browser is offline. Reads pause offline (they resume on reconnect), so every page used to read "Loading…" for ever and a member search did nothing, with no word of why. One notice in the shell now covers every page and goes by itself when the connection returns.

## AI-USAGE

| Date            | Step | What was done                                                                                                                                               |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B19  | Built the offline notice from a state check's finding (F4). Tests first (red: no alert after the connection drops), then the notice and its English string. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                               | Ref |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| Thu 24 Dec 2026 | B19 | Decided by Claude (technical, easy to undo). One notice in the shell, not a message on each page: TanStack's default (kept in api/query-client.ts) pauses reads offline so they resume on reconnect, so the fix is to say so once. Reads are not switched to fail at once offline. A first load with no connection never reaches the shell: the browser's own offline page shows, or the config gate's Service unavailable with Retry. |     |
