# b71-cost-share-trip

B71, the cost share on the trip page (M26: before asking, pending and booked) and when asking for a seat (M27).
`features.pricing` stays off. Not built yet: M29 (an invited passenger's page), M26's "How is this calculated?" and
M27's second tap when the amount changed (the server does not take the expected amount yet).

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B71  | Cloud thread (Claude Sonnet 5.6): the trip page and request sheet line, test first. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                  | Recorded in full |
| --------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sun 27 Dec 2026 | B71 | Decided by Claude: "drops if others join" shows only while the trip is scheduled and someone else could still take a seat; a pending rider sees the lower of today's and the seen amount. | x3-pricing §4.2  |
