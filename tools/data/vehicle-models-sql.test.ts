// The loading migration says exactly what the seed file says (B57; review-log X1-14).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCsv } from './build-vehicle-models.ts';
import { vehicleModelsSql } from './vehicle-models-sql.ts';

const root = join(import.meta.dirname, '../..');
const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');

describe('the car-model migration', () => {
  it('is what the seed file renders to', () => {
    const migrations = readdirSync(join(root, 'supabase/migrations')).filter((f) =>
      f.endsWith('_b57_vehicle_models.sql'),
    );
    expect(migrations).toHaveLength(1);
    expect(read(`supabase/migrations/${String(migrations[0])}`)).toBe(
      vehicleModelsSql(read('supabase/seed/vehicle_models.csv')),
    );
  });

  it('turns an empty cell into null, doubles a quote and links an alias by slug', () => {
    const sql = vehicleModelsSql("slug,model,variant,alias_of\na,O'Neill,,\nb,Twin,,a\n");
    expect(sql).toContain("('a', 'O''Neill', null),");
    expect(sql).toContain("where m.slug = 'b' and t.slug = 'a';");
    expect(sql).not.toContain('alias_of)');
  });
});

describe('the seed file', () => {
  // The picker shows make, model, variant and years only (M46): two rows alike there leave a member guessing
  // between two consumption figures.
  it('has no two models that look alike in the picker', () => {
    const looks = parseCsv(read('supabase/seed/vehicle_models.csv'), ',').map((r) =>
      [r['make'], r['model'], r['variant'], r['model_year_from']].join(' '),
    );
    expect(looks.filter((look, i) => looks.indexOf(look) !== i)).toEqual([]);
  });
});
