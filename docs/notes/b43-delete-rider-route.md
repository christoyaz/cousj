# b43-delete-rider-route

B43, found by the extended deletion attack test (PT-PRIV-02): a rider's pickup is a vertex of the driver's saved
route, so after the rider's account was deleted a finished trip still held the point, until the 30-day location step.
`svc.delete_account` now drops the route of every finished trip (arrived, completed, cancelled, lapsed) the member
held a seat on. A trip still ahead keeps its line for the recompute sweep to draw again; if that keeps failing until the trip
leaves, the old line stays until the 30-day step. A driver loses the drawn route
of those past trips a few weeks earlier than they would have.

## CHANGELOG

### Fixed

- B43: account deletion also removes the saved route of finished trips the member rode on.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B43  | Cloud thread (Claude Sonnet): the rider's pickup left in a saved route, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                           | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Sat 26 Dec 2026 | B43 | A deleted rider's pickup counts as their exact point: the whole route of a finished trip they held a seat on is removed at deletion, rather than redrawn (Claude). | this note        |
