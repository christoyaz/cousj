// The migration that loads supabase/seed/vehicle_models.csv into public.vehicle_models (design 04 §7.6, review-log
// X1-14; B57), written from the file so that no figure is typed by hand:
//
//   node tools/data/vehicle-models-sql.ts > supabase/migrations/<version>_b57_vehicle_models.sql
//
// A merged migration is never edited: a rebuilt seed needs a new migration.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './build-vehicle-models.ts';

const HEADER = `-- B57, extra X1: the car models of supabase/seed/vehicle_models.csv (design 04 §7.6, review-log X1-14), beside the
-- category rows of 20261225348700. Written by tools/data/vehicle-models-sql.ts; no figure is typed by hand. ADEME's
-- rows are under the Licence Ouverte 2.0, named in each row's licence_note. Forward-only.
`;

const literal = (value: string) => (value === '' ? 'null' : `'${value.replaceAll("'", "''")}'`);

export function vehicleModelsSql(csv: string): string {
  const rows = parseCsv(csv, ',');
  const columns = Object.keys(rows[0] ?? {}).filter((c) => c !== 'alias_of');
  const values = rows.map((r) => `  (${columns.map((c) => literal(r[c] ?? '')).join(', ')})`);
  // alias_of holds the twin's slug in the file; the ids are the database's to give.
  const aliases = rows
    .filter((r) => r['alias_of'] !== '')
    .map(
      (r) =>
        `update public.vehicle_models as m set alias_of = t.id from public.vehicle_models as t
where m.slug = ${literal(r['slug'] ?? '')} and t.slug = ${literal(r['alias_of'] ?? '')};\n`,
    );
  return `${HEADER}
insert into public.vehicle_models (${columns.join(', ')})
values
${values.join(',\n')}
on conflict (slug) do nothing;
${aliases.length > 0 ? `\n${aliases.join('')}` : ''}`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const path = join(import.meta.dirname, '../../supabase/seed/vehicle_models.csv');
  process.stdout.write(vehicleModelsSql(readFileSync(path, 'utf8')));
}
