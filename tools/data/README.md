# Data builders

`build-vehicle-models.ts` writes `supabase/seed/vehicle_models.csv` from the extracts in `sources/` (design 04 §7.6):

- `ademe-cars.csv`: ADEME Car Labelling, Licence Ouverte 2.0; its source, date and changes are in
  `ademe-cars.source.json`. Remake it with `--extract <the raw file>`, and update that file's date.
- `epa-vehicles.csv` with `epa-vehicles.source.json` (`dataUpdated`): not here yet (fueleconomy.gov was down on
  26 Dec 2026). When it is, the EPA rows and their aliases are added.

`vehicle-models-sql.ts` writes the migration that loads that file into `public.vehicle_models`. A rebuilt seed needs a
new migration.
