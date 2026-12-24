# b20-audit-page

The console's Audit log page (B20; 06 §9.11, C11).

Notes as built:

- `/audit`: the rows of `admin_list_audit`, filtered by Beirut date, staff member, action area and entity; keyset pages; a detail sheet with the full reason and the diff as escaped text.
- Filters stay in page state, never in the address. A focus or reconnect reads nothing again, since each read is audited (`DataTable` gains `autoRefetch`).
- New typed call `adminListAudit` and parser `parseAuditList`.

## CHANGELOG

### Added

- B20: the Audit log page in the staff console.

## AI-USAGE

| Date            | Step | What was done                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------ |
| Wed 23 Dec 2026 | B20  | Cloud thread (Claude Sonnet): the `/audit` page, its typed call and its tests. |
