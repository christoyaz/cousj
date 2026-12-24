# b36-cancelled-seat-page

DS-09: the page of a seat the driver cancelled says who cancelled, why and when (B36, 05 M26).

## CHANGELOG

### Fixed

- B36: a passenger whose seat the driver cancelled sees "Cancelled by driver: car problem" (or "Cancelled by driver"), the
  driver, the campus, the day and the time on the trip's page, with a way back to My trips, instead of "This trip is
  no longer available".

## AI-USAGE

| Date            | Step | What was done                                                                                   |
| --------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B36  | Cloud thread (Claude Sonnet): the cancelled seat's page from the member's own Trips row, tests. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Recorded in full |
| --------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B36 | Decided by Claude (technical; the student and the PC manager have not seen it): the page reads the member's own Trips row instead of letting `get_trip` answer a cancelled seat, so no access rule of 02 §5.3 changes and no field is added; the cost is that the page lives only while `list_my_trips` lists the cancelled seat (24 hours after the cancel, and again from the departure for 30 days). The member's own row also wins over the trip the search remembers, at the cost of two extra reads of the Trips rows on a prospect's page. | This note        |
