# b15-golden-km

The golden route distances are recorded from the graph now installed on staging, and the graph build checks them.

## CHANGELOG

### Changed

- B15: a routing graph build fails, and sends nothing, when one of the 12 golden file routes is more than 10 % off its recorded distance.

## AI-USAGE

| Date            | Step | What was done                                                           |
| --------------- | ---- | ----------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B15  | Golden route distances recorded and checked by the graph build (Sonnet) |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                    | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B15 | Decided by Claude (technical): Jounieh and Dora assert the design's 20.5 and 9.4 km from the seed's points (the design recorded no start; the graph answered 21.7 and 9.7 km, both within 10 %); the per-campus routes assert what the graph of 26 December first answered. | 04 §3.9, 09 §4.7 |
