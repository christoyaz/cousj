# b43-export-fn

B43 part 3b (DS-11): the `export-my-data` Edge Function, which builds the member's export file, stores it and hands out a link. The M60 screen and its client calls are part 4.

## CHANGELOG

### Added

- B43: the `export-my-data` function: asks for the member's export as the member, builds the zip (JSON, readable summary, README), stores it privately and answers a 15-minute link; a ready export can be signed again for what is left of its day.

## AI-USAGE

| Date            | Step | What was done                                                                                      |
| --------------- | ---- | -------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the export-my-data function, its tests, its config and one env name. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Recorded in full            |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| Tue 22 Dec 2026 | B43 | Decided by Claude (easy to undo): export-my-data takes the member's own token, asks for the export through `public.request_data_export` with the publishable key (so the export is the caller's by construction), and then also compares the build's `user_id` and `export_id` with the token's member and the new export before anything is stored (the service key can build any live request); a mismatch closes the export as failed and returns no link. A zip over 20 MB (the summary counted) is not stored: the export is closed as failed with `too_large`. A file whose export can no longer be marked ready is deleted at once. A link is 15 minutes, and a second link for a ready export is never past its expiry. The function answers `502 upstream_error` when the file is ready but the storage will not sign it; the app asks again with GET. The public address of the link is `SUPABASE_PUBLIC_URL` (https only). | docs/notes/b43-export-fn.md |
