// B47's campus sweep, its data (09 §4.5, §4.8): after the demo seed, every active campus has a trip a passenger can
// find from the trip's own starting spot, with the values the sweep types. Runs on the local stack, in a transaction
// that is rolled back.
import { execFileSync } from 'node:child_process';
import { parseSearchTrips } from '@cousj/schemas';
import { describe, expect, it } from 'vitest';
import { parseSweepRows, SWEEP_PREPARE_SQL, SWEEP_SQL, type SweepRow } from '../ci/campus-sweep.ts';
import { read } from '../checks/lib/repo.ts';
import { DB_CONTAINER } from '../security/db.ts';
import { demoSql } from './seed.ts';

const RANA = '5b000000-0000-4000-8000-000000000004';

/** psql as supabase_admin, which demo-wipe.sql needs. */
const admin = (script: string): string =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: script, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );

/** The seed, then `broken`, the sweep's own step, and what a search finds for each campus. All rolled back. */
function sweep(broken: string): { rows: SweepRow[]; found: { campus: string; found: boolean }[] } {
  // Other suites leave accounts behind, and the seed refuses a database that has one: the staging wipe goes first, as
  // the reset runs it (demo-wipe.int.test.ts), inside the transaction. The sweep's own SQL runs as the runner's role.
  const out = admin(`begin;
set local app.env = 'staging';
${read('tools/seed/demo-wipe.sql')}
${demoSql(new Date())}
set local role postgres;
${broken}
${SWEEP_PREPARE_SQL}
create temp table sweep as ${SWEEP_SQL.replace(/;\s*$/, '')};
select rows from sweep as s(rows);
select set_config('request.jwt.claims', '{"sub":"${RANA}","role":"authenticated"}', true);
select coalesce(jsonb_agg(jsonb_build_object('campus', r ->> 'campus', 'trip', r ->> 'trip', 'answer',
    public.search_trips('to_campus', c.id, st_y(p.location::geometry), st_x(p.location::geometry),
      (r ->> 'day')::date, (r ->> 'time')::time))), '[]')
  from sweep as s(rows)
  cross join jsonb_array_elements(s.rows) as r
  join public.campuses as c on c.code = r ->> 'campus'
  join public.places as p on p.name = r ->> 'place';
rollback;
`)
    .trim()
    .split('\n')
    .filter((line) => line.startsWith('['));
  return {
    rows: parseSweepRows(out[0] ?? '[]'),
    // Read as the app reads it: an answer it cannot parse shows no list at all.
    found: (
      JSON.parse(out.at(-1) ?? '[]') as { campus: string; trip: string; answer: unknown }[]
    ).map(({ campus, trip, answer }) => ({
      campus,
      found: parseSearchTrips(answer)?.some((t) => t.tripId === trip) ?? false,
    })),
  };
}

const CSH = "(select id from public.campuses where code = 'CSH')";
// The states the clock puts the seed in: CSH's one trip is its Wednesday one, which early on a Wednesday leaves the
// same day, and just after its departure is a week out, past the publish horizon until its arrival time.
const shift = (
  to: string,
): string => `update public.trips set departure_at = ${to}, latest_arrival_at = ${to}
    + interval '35 minutes', window_end_at = ${to} + interval '65 minutes',
    occurrence_date = (${to} at time zone 'Asia/Beirut')::date
  where campus_id = ${CSH} and direction = 'to_campus' and status = 'scheduled';`;

// A trip may only arrive inside the app's local time window (05:00 to 22:59 Beirut, 03 DL-6), and the sweep searches
// by arrival time (its copy of a trip keeps the arrival time when the window holds it). Late in the evening no such time is left today,
// so both moved cases take the next morning's first.
const SOON = `(select case
    when (soon.at)::time between time '05:00' and time '22:50' then now() + interval '10 minutes'
    else ((soon.at + interval '2 hours')::date + time '05:10') at time zone 'Asia/Beirut'
  end from (select (now() + interval '45 minutes') at time zone 'Asia/Beirut' as at) as soon)`;

// Tomorrow 00:05 Beirut, so it arrives at 00:40: outside the window at whatever hour the test runs.
const AFTER_MIDNIGHT = `((((now() at time zone 'Asia/Beirut')::date + 1) + time '00:05') at time zone 'Asia/Beirut')`;

describe('the campus sweep on the seeded stack', () => {
  it.each([
    ['as seeded', ''],
    ['with CSH’s only trip leaving soon', shift(SOON)],
    ['with CSH’s only trip past the publish horizon', shift(`(${SOON} + interval '7 days')`)],
    // A reset in the day's last minutes puts the seed's TODAY trip just after midnight, outside the search's window.
    ['with CSH’s only trip arriving just after midnight', shift(AFTER_MIDNIGHT)],
  ])('finds each campus’s trip with a search from its common spot, %s', (_name, broken) => {
    const { rows, found } = sweep(broken);
    expect(rows.filter((r) => r.trip === null || r.place === null)).toEqual([]);
    expect(found.filter((f) => !f.found)).toEqual([]);
    expect(found.map((f) => f.campus).sort()).toEqual(rows.map((r) => r.campus).sort());
    expect(rows.length).toBeGreaterThan(1);
  });
});
