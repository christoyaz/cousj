// The loading migration says exactly what the seed file says (B57; review-log X1-14).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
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
