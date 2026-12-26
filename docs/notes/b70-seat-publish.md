# b70-seat-publish

B70 part 2b, first piece (extra X3): `publish_trip` takes the driver's price choice, a weekly ride keeps it and each
of its trips takes it. `features.pricing` stays off.

## CHANGELOG

### Added

- Offering a ride accepts a price choice: suggested, lower or free (switched off).

## AI-USAGE

| Date            | Step | What was done                                                                                  |
| --------------- | ---- | ---------------------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): the price choice at publish and on weekly rides, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                            | Recorded in full       |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Sat 26 Dec 2026 | B70 | Decided by Claude (technical): a weekly ride's lowered price is checked against the highest suggestion among the dates made at publish. Each seat still takes the lower of the two. | x3-pricing-impact §3.3 |
| Sat 26 Dec 2026 | B70 | Owed before `features.pricing` goes on: the export's trips and weekly rides carry the price choice (B71, with the figures of requests and bookings).                                | b70 review             |
