# b57-model-seed

Extra X1's car model seed: the builder, the ADEME extract and `vehicle_models.csv`. Nothing is loaded into a database.

## CHANGELOG

### Added

- B57: the car model seed builder and a first seed of 125 rows from ADEME Car Labelling (Licence Ouverte 2.0), not
  loaded yet.

## AI-USAGE

| Date            | Step | What was done                                                                        |
| --------------- | ---- | ------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B57  | Cloud thread (Claude Sonnet): the car model seed builder and ADEME seed, test first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                                                                                                                                                                   | Affects          |
| --------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Sat 26 Dec 2026 | B57-17 | Decided by Claude: ADEME's file has no model year, so its rows cover only the year of its data (2026). An older car takes a category until EPA rows or a dated source give years.                                                                                                                          | Seed, M47        |
| Sat 26 Dec 2026 | B57-18 | Decided by Claude: the file has no test-cycle column; its four speed phases and mixed figure are read as WLTP (x 1.20), as 04 §7.6 says. The highest "mixed max" of a variant is kept.                                                                                                                     | Seed             |
| Sat 26 Dec 2026 | B57-19 | Decided by Claude: ADEME's plug-in hybrids are left out: the file gives the weighted figure with a charged battery, not the charge-sustaining one of 04 §7.1. Diesel, LPG and ethanol are left out too.                                                                                                    | Seed             |
| Sat 26 Dec 2026 | B57-20 | Decided by Claude: electric figures are read as Wh/km. A variant is engine litres and gearbox (the file has no cylinders; mild hybrids count as hybrids; cabriolets are left out), or an electric car's nominal kW. Petrol is RON 95 (no source gives the octane a car needs).                             | Seed             |
| Sat 26 Dec 2026 | B57-21 | Decided by Claude: the category follows body and class (hybrids by size, not the hybrid category), so a large hybrid is shown by its size. The category triggers no review: only a category default does (S0-139). CO2 is litres x 23.48, not ADEME's column. EPA rows without an extract are not made up. | Seed             |
| Sat 26 Dec 2026 | B57-22 | Decided by Claude: the kept models are a list in `tools/data/vehicle-models-list.ts`; `alias_of` in the CSV is the twin's slug; the eight category rows stay only in their migration.                                                                                                                      | Seed, B57 loader |
