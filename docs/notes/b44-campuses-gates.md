# b44-campuses-gates

C07 part 4c, second half (design 06 §9.7): a second tab on `/campuses/:id` lists the campus's gates, adds and edits
one, and closes or opens it, each with a reason; an edit sends the row read with it, so another admin's change is a
conflict and not undone; a moderator reads only. Proven by `GatesPanel.test.tsx` and `CampusDetailPage.test.tsx`.

## CHANGELOG

### Added

- Console: the gates and pickup points of a campus.

## AI-USAGE

| Date            | Step | What was done                                                  |
| --------------- | ---- | -------------------------------------------------------------- |
| Thu 24 Dec 2026 | B44  | Cloud thread (Claude Sonnet): C07 gates and pickup points tab. |
