// The database side of the shared bounds fixtures (06 §11; packages/schemas/fixtures/settings-bounds.json):
// private.value_matches gives each case the verdict the console's check gives it. Needs the local stack; reads only.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { psqlJson } from '../security/db.ts';

const cases = JSON.parse(
  readFileSync(
    new URL('../../packages/schemas/fixtures/settings-bounds.json', import.meta.url),
    'utf8',
  ),
) as { name: string; ok: boolean }[];

describe('private.value_matches on the shared bounds fixtures', () => {
  it('gives every case its verdict', () => {
    const literal = JSON.stringify(cases).replaceAll("'", "''");
    const verdicts = psqlJson(
      `select jsonb_agg(jsonb_build_object('name', c ->> 'name', ` +
        `'ok', private.value_matches(c -> 'value', c -> 'schema')) order by n) ` +
        `from jsonb_array_elements('${literal}'::jsonb) with ordinality as x (c, n)`,
    );
    expect(cases.length).toBeGreaterThan(20);
    expect(verdicts).toEqual(cases.map(({ name, ok }) => ({ name, ok })));
  });
});
