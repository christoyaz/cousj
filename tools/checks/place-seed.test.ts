// The public places of 02 §14.4 reach every deployed host through migrations, as the campuses do: the demo seed is
// loaded only on local, CI and staging. Every place the seed knows is a row of a reference migration, with the same
// id, name, kind, point, locality and district, so a place added or moved in the seed needs a new migration.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoPlaces, placesSql } from '../seed/seed.ts';
import { read, repoRoot } from './lib/repo.ts';

const folder = 'supabase/migrations';
const migrations = readdirSync(join(repoRoot, folder))
  .filter((f) => f.endsWith('_reference_places.sql'))
  .map((f) => read(`${folder}/${f}`))
  .join('\n');

describe('the reference places migration', () => {
  const rows = placesSql()
    .split('\n')
    .filter((line) => line.startsWith('  ('))
    .map((line) => line.replace(/,$/u, ''));

  it('has one row in the seed for every place', () => {
    expect(rows).toHaveLength(demoPlaces().length);
  });

  it('holds every place of the seed, byte for byte', () => {
    expect(rows.filter((row) => !migrations.includes(row))).toEqual([]);
  });

  it('never overwrites a place a host already has, and writes places only', () => {
    expect(migrations).toContain('where not exists');
    expect(migrations).toContain('on conflict (id) do nothing;');
    const sql = migrations.replace(/--.*$/gmu, '');
    expect(sql).not.toMatch(/\b(?:update|delete|truncate|drop|alter)\b/iu);
    expect(sql.match(/insert into \S+/gu)).toEqual(['insert into public.places']);
  });
});
