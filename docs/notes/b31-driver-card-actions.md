# b31-driver-card-actions

The driver card on a trip page offers Report, Block and the faculty (B31; 05 M35).

## CHANGELOG

### Fixed

- B31: a passenger can report or block the driver from the driver card on a trip, and sees their faculty.

## AI-USAGE

| Date            | Step | What was done                                                 |
| --------------- | ---- | ------------------------------------------------------------- |
| Thu 24 Dec 2026 | B31  | Cloud thread (Claude Sonnet): the driver card on a trip page. |

## decisions-log

| Date            | Id       | Decision                                                                                                                                  | Recorded in full |
| --------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B31-CARD | The card reads get_person_card for the faculty while it is open. A prospect's card stays without Report: a search row holds no driver id. | design 05 M35    |
