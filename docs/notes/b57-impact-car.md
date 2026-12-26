# b57-impact-car

Extra X1 before its flag: the impact figures use the members' own cars.

## CHANGELOG

### Changed

- B57/B72: a completed seat's impact figures use the passenger's default car and the driver's trip car.

## AI-USAGE

| Date            | Step | What was done                                                                       |
| --------------- | ---- | ----------------------------------------------------------------------------------- |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): `private.freeze_impact` reads both cars, pgTAP first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                                                                                                                                                         | Affects        |
| --------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Sat 26 Dec 2026 | B57-12 | The passenger's figure uses their active default car's L/100 km as stored (ice, hev, phev), else 8.0; an electric one saves no petrol (a record with 0 litres and no L_cf). The detour uses the trip's car, else 8.0 (an electric driver included). The car is read when the trip completes; records already frozen are not rewritten. Agreed with the B72 work. | Design 04 §8.1 |
