// The reference rows (campuses, holidays) reach every deployed host through a forward-only migration, and the smoke
// test refuses a host that has no active campus. Why: staging was deployed with no campus at all, because only
// `supabase db reset` loaded supabase/seed.sql and nothing in deploy.sh did (found 22 Dec 2026). What these tests
// pin: the migration never overwrites or deletes a row (an admin's console edit survives, and so does a deleted
// row that the migration has already run past); seed.sql no longer inserts the same rows (a `db reset` runs the
// migrations first and would collide); the smoke test counts active campuses on the real database.
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';
import { referenceRowsPath, referenceRowsSql } from './lib/reference-rows.ts';

/** The SQL without its `--` comment lines, so a rule is not read out of a comment. */
function code(sql: string): string {
  return sql
    .split('\n')
    .filter((line) => !/^\s*--/.test(line))
    .join('\n');
}

describe('the reference-rows migration', () => {
  it('exists once, with a version after the earlier migrations', () => {
    expect(referenceRowsPath()).toMatch(/^supabase\/migrations\/\d{14}_b23_reference_rows\.sql$/);
  });

  it('inserts the nine campuses and the holidays, each insert ending in on conflict do nothing', () => {
    const sql = code(referenceRowsSql());
    const inserts =
      sql.match(/insert into public\.(campuses|holidays)\b[\s\S]*?do nothing;/g) ?? [];
    expect(inserts).toHaveLength(2);
    const [campuses, holidays] = inserts;
    expect(campuses).toMatch(/insert into public\.campuses/);
    expect(campuses).toMatch(/on conflict \(code\) do nothing;$/);
    expect(holidays).toMatch(/insert into public\.holidays/);
    expect(holidays).toMatch(/on conflict \(local_date, campus_id\) do nothing;$/);
    expect(sql.match(/^\s*\('[A-Z]{2,6}(?:-[A-Z]{2,4})?', '/gm)).toHaveLength(9);
  });

  it('only inserts: no update, delete, truncate, upsert, drop or alter, and no function or trigger', () => {
    const sql = code(referenceRowsSql());
    expect(sql).not.toMatch(/\bdo update\b/i);
    expect(sql).not.toMatch(/\b(update|delete|truncate|drop|alter|create)\b/i);
  });
});

describe('supabase/seed.sql', () => {
  it('no longer inserts the campuses or the holidays (the migration does, and a db reset runs both)', () => {
    const sql = code(read('supabase/seed.sql'));
    expect(sql).not.toMatch(/insert into public\.(campuses|holidays)\b/);
    // the file stays: supabase/config.toml lists it, and the header says where the rows went
    expect(read('supabase/seed.sql')).toContain(referenceRowsPath().split('/').pop() ?? '?');
  });

  it('is still listed by the local stack, next to the local-only placeholders', () => {
    expect(read('supabase/config.toml')).toMatch(/sql_paths = \["\.\/seed\.sql"/);
  });
});

describe('smoke.sh', () => {
  const smoke = read('infra/scripts/smoke.sh');

  it('counts the active campuses on the database and fails when there is none', () => {
    expect(smoke).toMatch(/select count\(\*\) from public\.campuses where active/);
    const at = smoke.indexOf('from public.campuses where active');
    const after = smoke.slice(at, at + 600);
    expect(after).toMatch(/fail '[^']*no active campus/);
    expect(after).toMatch(/pass '/);
  });

  it('reads the count as a number: an empty or failed answer is a failure, not a pass', () => {
    expect(smoke).toMatch(/\[\[ "\$campuses" =~ \^\[0-9\]\+\$ \]\]/);
  });
});
