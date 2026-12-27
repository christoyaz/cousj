## CHANGELOG

### Added

- A database call that prices a sample trip with cost-share rules before they are published, for admins (B69, extra X3; off with pricing).

## AI-USAGE

| Date            | Step | What was done                                           |
| --------------- | ---- | ------------------------------------------------------- |
| Sun 27 Dec 2026 | B69  | Claude wrote the cost-share preview call and its tests. |

## decisions-log

| Date            | Id            | Decision                                                                                                                                             | Recorded in                                         |
| --------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Sun 27 Dec 2026 | B69-preview-1 | The publish's draft checks move into two private helpers that the preview shares. The preview applies a rush-hour window to the departure time only. | design 06 §9.12                                     |
| Sun 27 Dec 2026 | B69-preview-2 | The preview is a read with no audit code (06 §10); test 81 lists it with the other such reads and now also checks that none of them writes a table.  | supabase/tests/database/81-audit-catalogue.test.sql |
