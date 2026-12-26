# b69-real-page

The fuel page reader takes the layout the real page has (B69).

## CHANGELOG

### Fixed

- B69: the fuel price reader finds the price table behind the page's date filter, with its five-cell rows.

## AI-USAGE

| Date            | Step | What was done                                                                                                     |
| --------------- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B69  | Cloud thread (Claude Sonnet): the reader accepts the real page's layout, tested on an invented copy of its shape. |

## decisions-log

| Date            | Id    | Decision                                                                                                                                                                                                                                                                                                               | Recorded in full                  |
| --------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Sat 26 Dec 2026 | B69-2 | Decided by Claude: between the heading and the price table only a date filter's elements stand, with text in its labels and tables alone; a price row may be name, price, arrow, change, arrow, after an empty first row; a `form` may wrap the page. Replaces "nothing but markup between the heading and the table". | design 04 §7.7.1 item 1, as built |
