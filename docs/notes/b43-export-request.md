# b43-export-request

B43 part 1 (DS-11): the data export's request side, in the database.

## CHANGELOG

### Added

- B43: the data export's request side: the `data_exports` table and private `exports` bucket, `request_data_export`, `get_data_export`, and the service calls that close an export (`svc.export_mark_ready`, `svc.export_mark_failed`).

## AI-USAGE

| Date            | Step | What was done                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| Tue 22 Dec 2026 | B43  | Cloud thread (Claude Sonnet): data export request side, rebuilt on main from the 15 Dec branch `step/b43-export-fn`. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                   | Recorded in full                 |
| --------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Tue 22 Dec 2026 | B43 | Decided by Claude (easy to undo; B43 split): the export is built in parts: (1) request side, (2) content and `svc.export_account`, (3) `export-my-data` and the client, (4) M60, then deletion and the retention job. The 15 Dec migration is reused as text only: `check_transition` and `audit_catalogue` are copied from main's newest versions with one addition each. | docs/notes/b43-export-request.md |

## steps-status

```yaml
steps:
  B43:
    notes: 'part 1 built: the privacy centre page (M58), the Consents page data (list_my_consents), the export request side (data_exports, request_data_export, get_data_export, export_mark_ready and export_mark_failed); the export content, its function, M60, deletion (M61) and the retention job are not built'
```
