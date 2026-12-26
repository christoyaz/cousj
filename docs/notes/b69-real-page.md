# b69-real-page

The fuel page reader takes the layout the real page has (B69).

## CHANGELOG

### Fixed

- B69: the fuel price reader reads the real page's layout: its date filter and its five-cell price rows.

## AI-USAGE

| Date            | Step | What was done                                                                                                         |
| --------------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet 5.6): the reader accepts the real page's layout, tested on an invented copy of its shape. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                                                                                                                           | Recorded in full                                    |
| --------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Sat 26 Dec 2026 | B69-2 | Decided by Claude: the date filter is taken as one calendar, its elements and texts in their order, not skipped or judged by shape, after review rounds showed that judging its text loosely let a visitor see another date; arrow cells are empty and a change needs its sign; a `form` and a height of 100% may wrap the page. A changed page then gives no price, and the admin's manual entry is the fallback. | design 04 §7.7.1 item 1, as built; runbooks/jobs.md |
| Sat 26 Dec 2026 | B69-3 | Decided by Claude on the PC manager's run of the real page: the last arrow may read `<<`; below the prices, a whole table that passes the strict calendar test is left out of the search for another price. Loosens B69-2 only for such tables.                                                                                                                                                                    | design 04 §7.7.1 item 1, as built                   |
