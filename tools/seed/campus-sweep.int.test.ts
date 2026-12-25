// B47's campus sweep, its data (09 §4.5, §4.8): after the demo seed, every active campus has a trip a passenger can
// find from the trip's own starting spot, with the values the sweep types. Runs on the local stack, in a transaction
// that is rolled back.
import { describe, expect, it } from 'vitest';
import { parseSweepRows, SWEEP_SQL } from '../ci/campus-sweep.ts';
import { psql } from '../security/db.ts';
import { demoSql } from './seed.ts';

const RANA = '5b000000-0000-4000-8000-000000000004';

describe('the campus sweep on the seeded stack', () => {
  it('finds each campus’s trip with a search from its common spot', () => {
    const out = psql(`begin;
${demoSql(new Date())}
create temp table sweep as ${SWEEP_SQL.replace(/;\s*$/, '')};
select rows from sweep as s(rows);
select set_config('request.jwt.claims', '{"sub":"${RANA}","role":"authenticated"}', true);
select coalesce(json_agg(json_build_object('campus', r ->> 'campus', 'found', public.search_trips('to_campus',
    c.id, st_y(p.location::geometry), st_x(p.location::geometry), (r ->> 'day')::date, (r ->> 'time')::time)::text
      like '%' || (r ->> 'trip') || '%')), '[]')
  from sweep as s(rows), jsonb_array_elements(s.rows) as r
  join public.campuses as c on c.code = r ->> 'campus'
  join public.places as p on p.name = r ->> 'place';
rollback;
`)
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('['));
    const rows = parseSweepRows(out[0] ?? '[]');
    const found = JSON.parse(out.at(-1) ?? '[]') as { campus: string; found: boolean }[];
    expect(found.filter((f) => !f.found)).toEqual([]);
    expect(found.map((f) => f.campus).sort()).toEqual(rows.map((r) => r.campus).sort());
    expect(rows.filter((r) => r.trip === null || r.place === null)).toEqual([]);
    expect(rows.length).toBeGreaterThan(1);
  });
});
