// B23 parts a1, a2 and IE1 against the running local stack (pnpm dev:up; pnpm int:test): the generated demo seed loads
// through the database's own constraints, triggers and grants, gives the rows and states of 02 §14.3–§14.4
// that exist on main, and refuses a database that already holds an account. Everything runs in a
// transaction that is rolled back, so the local database keeps what it had.
import { describe, expect, it } from 'vitest';
import { psql } from '../security/db.ts';
import { beirutClock, demoPlan, demoSql, localities, localitiesSql } from './seed.ts';

// The seed is dated from the moment it runs, as `pnpm demo:reset` dates it, since the helpers read its rows
// against the database's own clock (`now()`): a fixed date here ran out when the 7-day suspension it gives
// Tarek ended (Wed 9 Dec 2026, 08:00 UTC), and Tarek read as active.
const KARIM = '5b000000-0000-4000-8000-000000000001';
const JAD = '5b000000-0000-4000-8000-000000000003';
const YARA = '5b000000-0000-4000-8000-000000000011';
const TAREK = '5b000000-0000-4000-8000-000000000008';
const MAYA = '5b000000-0000-4000-8000-000000000002';
const LEA = '5b000000-0000-4000-8000-000000000009';
const RAMI = '5b000000-0000-4000-8000-000000000018';
const FIND01_DRIVER = '5b000000-0000-4000-8000-000000000016';
const TODAY = 'd2300000-0000-4000-8000-000000000003';
const T0 = 'd2300000-0000-4000-8000-000000000014';
const T1 = 'a2800000-0000-4000-8000-000000000001';
const MAYA_RIDE = 'd2300000-0000-4000-8000-000000000016';
const CSH_TRIP = 'd2300000-0000-4000-8000-000000000006';

/**
 * Whether today's trip, Karim's, leaves on a Monday in Beirut. It departs a few minutes after the reset (480 s), so
 * for a reset in the last minutes of a Sunday or a Monday it is already on the next day: the weekday is that of the
 * trip's own departure, never of the reset instant.
 */
const todayLeavesOnMonday = (reset: Date): boolean => {
  const today = demoPlan(reset).trips.find((t) => t.id === TODAY);
  if (today === undefined) throw new Error('the demo plan has no TODAY trip');
  return beirutClock(today.departureAt).weekday === 1;
};

/** Karim's scheduled trips to a campus that leave on a Monday (Beirut); `butToday` leaves out today's trip. */
const karimMondays = (butToday = false): string => `(select count(*) from public.trips
  where driver_id = '${KARIM}' and status = 'scheduled' and direction = 'to_campus'
    and extract(isodow from departure_at at time zone 'Asia/Beirut') = 1${butToday ? ` and id <> '${TODAY}'` : ''})`;

/**
 * What the series job did, accounted for date by date (03 §3.2), whatever day the reset falls on. A candidate is a
 * date of an active series in the job's window (from today to the horizon's date, on one of its weekdays, leaving
 * after the lead and before the horizon). Each is made, or skipped for a holiday, or skipped for a clash with a
 * trip of the driver; none is lost, and none is made on a holiday. `window_has_holiday` tells the caller whether
 * the break (24 Dec to 3 Jan, 02 §14.1) cuts the horizon, in which case few trips are made, rightly.
 */
/** What `seriesAccounts` must read for a job that dropped nothing and made nothing it should not. */
const ACCOUNTS_OK = {
  balanced: true,
  lost: 0,
  made_on_holidays: 0,
  holiday_skips_not_holidays: 0,
  conflict_skips_unexplained: 0,
};
const seriesAccounts = (
  now: Date,
): string => `(with at as (select '${now.toISOString()}'::timestamptz as now),
  cand as (
    select s.id as series_id, s.driver_id, s.campus_id, s.tz, d.day
    from public.trip_series as s cross join at
    cross join lateral (
      select greatest(s.starts_on, (at.now at time zone s.tz)::date) + n as day
      from generate_series(0, least(coalesce(s.ends_on, 'infinity'::date),
        (private.publish_horizon_end(at.now) at time zone s.tz)::date)
        - greatest(s.starts_on, (at.now at time zone s.tz)::date)) as n) as d
    where s.status = 'active' and extract(isodow from d.day)::smallint = any (s.weekdays)
      and (d.day + s.local_departure_time) at time zone s.tz
        > at.now + make_interval(mins => (private.setting('trip.publish_min_lead') #>> '{}')::integer)
      and (d.day + s.local_departure_time) at time zone s.tz <= private.publish_horizon_end(at.now))
  select json_build_object(
    'candidates', (select count(*) from cand),
    'balanced', (select count(*) from cand) = (select count(*) from public.trips where series_id is not null)
      + (select count(*) from public.trip_series_exceptions where kind in ('holiday_skip', 'conflict_skip')),
    'made', (select count(*) from public.trips where series_id is not null),
    'holiday_skips', (select count(*) from public.trip_series_exceptions where kind = 'holiday_skip'),
    'conflict_skips', (select count(*) from public.trip_series_exceptions where kind = 'conflict_skip'),
    'lost', (select count(*) from cand as c
             where not exists (select 1 from public.trips as t where t.series_id = c.series_id and t.occurrence_date = c.day)
               and not exists (select 1 from public.trip_series_exceptions as x
                               where x.series_id = c.series_id and x.local_date = c.day
                                 and x.kind in ('holiday_skip', 'conflict_skip'))),
    'made_on_holidays', (select count(*) from public.trips as t
                         where t.series_id is not null and private.is_holiday(t.occurrence_date, t.campus_id)),
    'holiday_skips_not_holidays', (select count(*) from public.trip_series_exceptions as x
                                   join public.trip_series as s on s.id = x.series_id
                                   where x.kind = 'holiday_skip' and not private.is_holiday(x.local_date, s.campus_id)),
    -- a conflict skip needs a live trip or seat of the driver that overlaps the occurrence's whole window, as the job
    -- builds it (departure, then the later of the latest arrival and the planned one, plus 30 minutes)
    'conflict_skips_unexplained', (select count(*) from public.trip_series_exceptions as x
                                   join public.trip_series as s on s.id = x.series_id
                                   where x.kind = 'conflict_skip' and not private.user_has_overlap(s.driver_id,
                                     (x.local_date + s.local_departure_time) at time zone s.tz,
                                     coalesce((x.local_date + s.local_latest_arrival_time) at time zone s.tz,
                                       ((x.local_date + s.local_departure_time) at time zone s.tz)
                                         + make_interval(secs => s.route_duration_s),
                                       ((x.local_date + s.local_departure_time) at time zone s.tz) + interval '2 hours')
                                       + interval '30 minutes')),
    'window_has_holiday', (select exists (select 1 from public.holidays as h cross join at
                             where h.local_date between (at.now at time zone 'Asia/Beirut')::date
                               and (private.publish_horizon_end(at.now) at time zone 'Asia/Beirut')::date))))`;

/**
 * Runs the seed on an emptied database inside a rolled-back transaction, then `query` (one JSON value). The
 * requests, seats and trips go first: a database that already holds a demo seed (`pnpm demo:reset`) cannot lose a driver.
 */
function seeded(query: string, now: Date = new Date(), before = ''): unknown {
  // Dated per call: today's trip departs 480 s after the reset, so a reset instant fixed at load would be stale.
  const out = psql(`begin;
delete from public.ride_requests;
delete from public.bookings;
delete from public.trips;
delete from auth.users;
${before}
${demoSql(now)}
${query};
rollback;
`);
  return JSON.parse(out.trim().split('\n').at(-1) ?? 'null');
}

interface SeriesDay {
  series: number;
  accounts: Record<string, unknown> & { window_has_holiday: boolean; made: number };
  s1_off_days: number;
  s1_off_time: number;
  r1_made: number;
  return_time: string[] | null;
  mondays: number;
  mondays_not_today: number;
  routed: boolean;
  job_ran: boolean;
  job_errors: number;
  clash: number;
}

/**
 * Seeds a reset at `now` and returns what is wrong with the series the job made, as a list (empty when all holds):
 * Karim's S1 only on Tuesday to Friday at 07:25 and his return at 17:30 (when the job made any: a reset inside the
 * break makes none), his Monday trips (today's on a Monday, none else), every candidate date accounted for, no trip
 * on a holiday, and on a horizon with no holiday more than ten trips made.
 */
function seriesProblems(now: Date): string[] {
  const r = seeded(
    `select json_build_object(
      'series', (select count(*) from public.trip_series where status = 'active'),
      'accounts', ${seriesAccounts(now)},
      's1_off_days', (select count(*) from public.trips as t join public.trip_series as s on s.id = t.series_id
                      where (s.driver_id = '${KARIM}' and s.direction = 'to_campus'
                            and extract(isodow from t.departure_at at time zone 'Asia/Beirut') not in (2, 3, 4, 5))),
      's1_off_time', (select count(*) from public.trips as t join public.trip_series as s on s.id = t.series_id
                      where s.driver_id = '${KARIM}' and s.direction = 'to_campus'
                        and (t.departure_at at time zone 'Asia/Beirut')::time <> '07:25'),
      'r1_made', (select count(*) from public.trips as t join public.trip_series as s on s.id = t.series_id
                  where s.driver_id = '${KARIM}' and s.direction = 'from_campus'),
      'return_time', (select json_agg(distinct (t.departure_at at time zone 'Asia/Beirut')::time::text)
                      from public.trips as t join public.trip_series as s on s.id = t.series_id
                      where s.driver_id = '${KARIM}' and s.direction = 'from_campus'),
      'mondays_not_today', ${karimMondays(true)},
      'mondays', ${karimMondays()},
      'routed', (select coalesce(bool_and(route_status = 'ready' and route_line is not null), true) from public.trips
                 where series_id is not null),
      -- at least one run: the database's own hourly job (pg_cron, at :05) may add a committed row beside the seed's
      'job_ran', (select count(*) >= 1 from private.job_runs where job = 'materialise-series'),
      'job_errors', (select count(*) from private.job_runs where job = 'materialise-series' and error is not null),
      'clash', (select count(*) from public.trips as a join public.trips as b
                on a.driver_id = b.driver_id and a.id < b.id and a.status <> 'cancelled' and b.status <> 'cancelled'
                and tstzrange(a.departure_at, a.window_end_at) && tstzrange(b.departure_at, b.window_end_at)))`,
    now,
  ) as SeriesDay;
  const monday = todayLeavesOnMonday(now);
  const bad: string[] = [];
  const expectEqual = (name: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want))
      bad.push(`${name}=${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
  };
  expectEqual('series', r.series, 6);
  for (const [name, want] of Object.entries(ACCOUNTS_OK)) expectEqual(name, r.accounts[name], want);
  expectEqual('s1_off_days', r.s1_off_days, 0);
  expectEqual('s1_off_time', r.s1_off_time, 0);
  expectEqual('return_time', r.return_time, r.r1_made > 0 ? ['17:30:00'] : null);
  expectEqual('mondays', r.mondays, monday ? 1 : 0);
  expectEqual('mondays_not_today', r.mondays_not_today, 0);
  expectEqual('routed', r.routed, true);
  expectEqual('job_ran', r.job_ran, true);
  expectEqual('job_errors', r.job_errors, 0);
  expectEqual('clash', r.clash, 0);
  // On an ordinary week the horizon holds well over ten occurrences; the break (24 Dec to 3 Jan) cuts it, rightly.
  if (!r.accounts.window_has_holiday && r.accounts.made <= 10)
    bad.push(`made=${String(r.accounts.made)} with no holiday in the horizon`);
  return bad;
}

describe('the demo seed on the local database', () => {
  it('loads the 40 members and the 35 trips with their stops', () => {
    expect(
      seeded(`select json_build_object(
        'users', (select count(*) from auth.users),
        'identities', (select count(*) from auth.identities where provider = 'keycloak'),
        'profiles', (select count(*) from public.profiles where is_demo),
        'links', (select count(*) from private.identity_links),
        'roles', (select count(*) from public.user_roles),
        -- the 35 one-off trips (22, and the 13 of B104's density); the series' own occurrences (IE2) depend on the day of the reset and are counted below
        'trips', (select count(*) from public.trips where series_id is null),
        'stops', (select count(*) from public.trip_stops as s join public.trips as t on t.id = s.trip_id
                  where t.series_id is null),
        'blocks', (select count(*) from public.blocks))`),
    ).toEqual({
      users: 40,
      identities: 40,
      profiles: 40,
      links: 40,
      roles: 2,
      trips: 35,
      stops: 88,
      blocks: 2,
    });
  });

  it("records the cancelled trip's cancel time and that a member cancelled it (B36's trips_cancelled_chk)", () => {
    expect(
      seeded(`select json_agg(json_build_object(
        'at', t.cancelled_at is not null and t.cancelled_at < t.departure_at,
        'by_member', t.cancelled_by = 'member'))
        from public.trips as t where t.status = 'cancelled'`),
    ).toEqual([{ at: true, by_member: true }]);
  });

  it('leaves no NULL in the auth.users text columns GoTrue reads, so a persona can sign in', () => {
    // GoTrue scans these four as strings: a NULL fails every sign-in of the seeded account with
    // "converting NULL to string is unsupported" (found Wed 2 Dec on a demo:reset database).
    expect(
      seeded(`select json_build_object('nulls', (select count(*) from auth.users
        where confirmation_token is null or recovery_token is null or email_change_token_new is null
          or email_change is null))`),
    ).toEqual({ nulls: 0 });
  });

  it('gives the account states and the Verified mark the helpers read', () => {
    expect(
      seeded(`select json_build_object(
        'karim_active', private.is_active_member('${KARIM}'),
        'yara_active', private.is_active_member('${YARA}'),
        'tarek_active', private.is_active_member('${TAREK}'),
        'karim_verified', private.is_verified('${KARIM}'),
        'jad_verified', private.is_verified('${JAD}'))`),
    ).toEqual({
      karim_active: true,
      yara_active: false,
      tarek_active: false,
      karim_verified: true,
      jad_verified: false,
    });
  });

  it('shows Karim his own six trips through RLS, and Jad only T1, the trip he has asked a seat on', () => {
    const karim = seeded(
      `set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "${KARIM}", "role": "authenticated"}', true);
select json_build_object('n', (select count(*) from public.trips where series_id is null))`,
    );
    expect(karim).toEqual({ n: 6 });
    const jad = seeded(
      `set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "${JAD}", "role": "authenticated"}', true);
select json_build_object('n', (select count(*) from public.trips), 'only', (select min(id::text) from public.trips))`,
    );
    expect(jad).toEqual({ n: 1, only: T1 });
  });

  it('lists common spots for a campus through list_places (05 M17), public places only', () => {
    const out = seeded(
      `set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "${KARIM}", "role": "authenticated"}', true);
select json_build_object('cst', jsonb_array_length(public.list_places((select id from public.campuses where code = 'CST'))),
  'csh', jsonb_array_length(public.list_places((select id from public.campuses where code = 'CSH'))),
  'gates', (select count(*) from public.places where kind = 'campus_gate'),
  'seeded', (select count(*) from public.places where name in ('Kaslik exit', 'Ghazir', 'Zahle, Boulevard')))`,
    ) as { cst: number; csh: number; gates: number; seeded: number };
    expect(out.cst).toBeGreaterThan(5);
    expect(out.csh).toBeGreaterThan(5);
    expect(out.gates).toBe(0);
    expect(out.seeded).toBe(3);
  });

  it('loads each town name once, and none that a place nearby already names (B94)', () => {
    // One spelling for the comparison: case, hyphens, "el"/"al" and doubled letters do not make another place.
    const key = (column: string) =>
      `regexp_replace(regexp_replace(private.place_key(${column}, ''), '\\m(el|al) ', '', 'g'), '(.)\\1+', '\\1', 'g')`;
    const out = seeded(
      `select json_build_object('towns', (select count(*) from private.place_names),
  'twice', (select count(*) from private.place_names n join public.places p
    on extensions.st_dwithin(p.location, n.location, 3000) and ${key('p.name')} = ${key('n.name')}
    where n.name <> 'El Hamra'))`,
    ) as { towns: number; twice: number };
    expect(out.twice).toBe(0);
    expect(out.towns).toBeGreaterThan(1500);
    expect(out.towns).toBeLessThanOrEqual(localities().length);
  });

  it('finds Beirut’s Hamra under the name with its article too (B94)', () => {
    const out = seeded(
      `update public.app_settings set value = 'true' where key = 'features.place_search';
select set_config('request.jwt.claims', '{"sub": "${KARIM}", "role": "authenticated"}', true);
select json_build_object('beirut', (select count(*) from jsonb_array_elements(public.search_places('El Hamra')) as h
  where h ->> 'district' = 'Beirut'))`,
    ) as { beirut: number };
    expect(out.beirut).toBeGreaterThan(0);
  });

  it('replaces older town rows with the file, and leaves every place (B94)', () => {
    const out = seeded(
      `insert into private.place_names (id, name, location, locality, district)
values ('b9400000-0000-4000-8000-00000000aaaa', 'Gone town', 'SRID=4326;POINT(35.6 33.9)', 'Metn', 'Metn');
update private.place_names set name = 'Old name' where id = (select id from private.place_names where name <> 'Gone town' order by id limit 1);
create temp table spots as select count(*) as n from public.places;
${localitiesSql()}
select json_build_object('old', (select count(*) from private.place_names where name in ('Gone town', 'Old name')),
  'spots', (select count(*) from public.places) - (select n from spots))`,
    ) as { old: number; spots: number };
    expect(out).toEqual({ old: 0, spots: 0 });
  });

  it('refuses a second load on a database that already holds accounts', () => {
    // psql stops at the guard without reading the rest of a long script, so the throw can be node's EPIPE: the
    // refusal is then in psql's own error output.
    let said = '';
    try {
      seeded(`${demoSql(new Date())}\nselect 'null'::json`);
    } catch (error) {
      said = `${(error as Error).message}\n${(error as { stderr?: string }).stderr ?? ''}`;
    }
    expect(said).toMatch(/demo seed refused/);
  });

  it('seeds the rides: 18 seats (7 upcoming, 11 completed), 12 pending requests, one chat per seat', () => {
    expect(
      seeded(`select json_build_object(
        'confirmed', (select count(*) from public.bookings where status = 'confirmed'),
        'completed', (select count(*) from public.bookings where status = 'completed'),
        'pending', (select count(*) from public.ride_requests where status = 'pending' and kind = 'request'),
        'accepted', (select count(*) from public.ride_requests where status = 'accepted' and booking_id is not null),
        'chats', (select count(*) from public.conversations),
        'quiet', (select count(*) from public.conversations as c join public.bookings as b on b.id = c.booking_id
                  where b.status not in ('no_show', 'disputed', 'cancelled_by_passenger', 'cancelled_by_driver') and (select count(*) from public.messages where conversation_id = c.id) < 3),
        'future', (select count(*) from public.messages where created_at > now()),
        'seats_ok', (select bool_and(t.seats_booked = (select count(*) from public.bookings as b
                       where b.trip_id = t.id and b.status in ('confirmed', 'boarded'))) from public.trips as t),
        'open_done_stops', (select count(*) from public.trip_stops as s join public.bookings as b on b.id = s.booking_id
                            where b.status = 'completed' and s.status <> 'done'),
        'unsourced', (select count(*) from public.bookings where status = 'completed' and arrival_source is null))`),
    ).toEqual({
      confirmed: 7,
      completed: 11,
      pending: 12,
      accepted: 22, // the 18 seats (B104's 5 past commutes among them), the 2 absent passengers of IE2 and the 2 late cancellations of IE3
      chats: 22,
      quiet: 0,
      future: 0,
      seats_ok: true,
      open_done_stops: 0,
      unsourced: 0,
    });
  });

  it('seeds the pins and the invites: 8 pins over 3 campuses or more, 4 invites on open pins, none near a scene', () => {
    expect(
      seeded(`select json_build_object(
        'pins', (select json_object_agg(status, n) from (select status, count(*) as n from public.passenger_requests
                  group by status) as x),
        'campuses', (select count(distinct campus_id) >= 3 from public.passenger_requests),
        'invites', (select count(*) from public.ride_requests as r join public.passenger_requests as p
                      on p.id = r.passenger_request_id and p.passenger_id = r.passenger_id and p.status = 'open'
                    where r.kind = 'invite' and r.status = 'pending' and r.expires_at > now()),
        'on_karims', (select count(*) from public.ride_requests where kind = 'invite' and driver_id = '${KARIM}'),
        'to_maya', (select count(*) from public.ride_requests where kind = 'invite' and passenger_id = '${MAYA}'))`),
    ).toEqual({
      pins: { open: 6, matched: 1, expired: 1 },
      campuses: true,
      invites: 4,
      on_karims: 0,
      to_maya: 0,
    });
  });

  it('seeds T0’s trip day: the driver’s start, one ended live session and the geofence arrival', () => {
    expect(
      seeded(`select json_build_object(
        'trip', (select json_build_object('started', t.driver_started_at is not null, 'arrived', t.arrived_at is not null,
                   'source', t.arrival_source, 'status', t.status) from public.trips as t where t.id = '${T0}'),
        'sessions', (select count(*) from public.live_sessions),
        'ended', (select count(*) from public.live_sessions where trip_id = '${T0}' and end_reason = 'campus_reached'
                  and ended_at is not null and started_at < ended_at),
        'arrivals', (select count(*) from public.arrival_events where trip_id = '${T0}' and booking_id is null
                     and kind = 'arrived' and source = 'geofence'))`),
    ).toEqual({
      trip: { started: true, arrived: true, source: 'geofence', status: 'completed' },
      sessions: 1,
      ended: 1,
      arrivals: 1,
    });
  });

  it('leaves T0 as the RPCs would: started once, on time, a row per seat, the session’s own expiry', () => {
    expect(
      seeded(`select json_build_object(
        'trip', (select json_build_object('one_start', t.driver_started_at = t.started_at, 'late', t.late_status,
                   'late_by_s', t.late_by_s, 'boarded_first', t.boarding_at < t.driver_started_at,
                   'completed_after', t.completed_at > t.arrived_at) from public.trips as t where t.id = '${T0}'),
        'events', (select json_build_object('rows', count(*), 'events', count(distinct client_event_id),
                     'dwell', bool_and(evidence ? 'dwell_s'),
                     'trip_late_by_s', max(late_by_s) filter (where booking_id is null),
                     'seat_late_by_s', count(late_by_s) filter (where booking_id is not null))
                   from public.arrival_events where trip_id = '${T0}'),
        'expiry', (select s.expires_at = least(t.latest_arrival_at + interval '30 minutes', s.started_at + interval '2 hours')
                   from public.live_sessions as s join public.trips as t on t.id = s.trip_id where t.id = '${T0}'))`),
    ).toEqual({
      trip: {
        one_start: true,
        late: 'on_time',
        late_by_s: 0,
        boarded_first: true,
        completed_after: true,
      },
      events: { rows: 3, events: 1, dwell: true, trip_late_by_s: 0, seat_late_by_s: 0 },
      expiry: true,
    });
  });

  it('loads where no live-location notice is published, without the live session', () => {
    expect(
      seeded(
        `select json_build_object('sessions', (select count(*) from public.live_sessions),
        'trips', (select count(*) > 20 from public.trips))`,
        new Date(),
        `delete from public.legal_documents where kind = 'live_location_notice';`,
      ),
    ).toEqual({ sessions: 0, trips: true });
  });

  it('writes an inbox row for each seeded seat and invite, a few unread, none new and unread for Karim or Maya', () => {
    expect(
      seeded(`select json_build_object(
        'accepted', (select count(*) from public.notifications as n join public.bookings as b
                       on n.dedupe_key = 'seed:request.accepted:' || b.id),
        'seats', (select count(*) from public.bookings where ride_request_id in
                   (select id from public.ride_requests where kind = 'request' and status = 'accepted')),
        'invited', (select count(*) from public.notifications where type = 'invite.created'),
        'unread_seeded', (select count(*) from public.notifications where dedupe_key like 'seed:%' and read_at is null),
        'unread_demo', (select count(*) from public.notifications where dedupe_key like 'seed:%' and read_at is null
                        and user_id in ('${KARIM}', '${MAYA}')),
        'pushes', (select count(*) from private.notification_outbox as o join public.notifications as n
                     on n.id = o.notification_id where n.dedupe_key like 'seed:%'))`),
    ).toEqual({ accepted: 22, seats: 22, invited: 4, unread_seeded: 4, unread_demo: 0, pushes: 0 });
  });

  it('DS-02 and DS-03: the demo profile, no upcoming Monday trip for Karim but today’s on a Monday, no completed drive for the find-01 driver', () => {
    // Today's trip departs 480 s after the reset and is Karim's: on a Monday (Beirut) it is the one Monday trip he
    // holds, and nothing else of his is on a Monday (T1 and T2 skip Mondays, his series run Tuesday to Friday).
    const now = new Date();
    const monday = todayLeavesOnMonday(now);
    expect(
      seeded(
        `select json_build_object(
        'profile', (select value #>> '{}' from public.app_settings where key = 'profile'),
        'lead', (select value #>> '{}' from public.app_settings where key = 'trip.publish_min_lead'),
        'expiry', (select value #>> '{}' from public.app_settings where key = 'request.expiry_before_departure'),
        'find01_done', (select count(*) from public.trips
                        where driver_id = '${FIND01_DRIVER}' and status = 'completed'),
        'mondays', ${karimMondays()},
        'mondays_not_today', ${karimMondays(true)})`,
        now,
      ),
    ).toEqual({
      profile: 'demo',
      lead: '2',
      expiry: '1',
      find01_done: 0,
      mondays: monday ? 1 : 0,
      mondays_not_today: 0,
    });
  });

  it('DS-04: Karim has two pending requests, Léa’s and Jad’s, both on T1', () => {
    expect(
      seeded(`select json_build_object(
        'who', (select json_agg(r.passenger_id::text order by r.passenger_id) from public.ride_requests as r
                where r.driver_id = '${KARIM}' and r.status = 'pending'),
        'trips', (select json_agg(distinct r.trip_id::text) from public.ride_requests as r
                  where r.driver_id = '${KARIM}' and r.status = 'pending'))`),
    ).toEqual({ who: [JAD, LEA], trips: [T1] });
  });

  it('DS-05: Maya and Karim have a chat on T1 and on today’s trip', () => {
    expect(
      seeded(`select json_build_object('trips', (select json_agg(c.trip_id::text order by c.trip_id)
        from public.conversations as c where c.driver_id = '${KARIM}' and c.passenger_id = '${MAYA}'
          and c.trip_id in ('${T1}', '${TODAY}')))`),
    ).toEqual({ trips: [T1, TODAY] });
  });

  it('DS-06: a Wednesday trip to CSH passes within 3 km of Kaslik exit and arrives by its promise', () => {
    expect(
      seeded(`select json_build_object(
        'wednesday', extract(isodow from t.departure_at at time zone 'Asia/Beirut') = 3,
        'campus', c.code,
        'near', extensions.st_dwithin(t.route_line, h.home_pin, 3000),
        'in_time', t.planned_arrival_at <= t.latest_arrival_at)
        from public.trips as t
        join public.campuses as c on c.id = t.campus_id
        join public.trips as h on h.id = '${T1}'
        where t.id = '${CSH_TRIP}'`),
    ).toEqual({ wednesday: true, campus: 'CSH', near: true, in_time: true });
  });

  it('DS-07: Maya holds one seat on today’s trip, picked up first at Kaslik exit, and the trip arrives in time', () => {
    expect(
      seeded(`select json_build_array(b.status, b.pickup_label, t.seats_booked, s.label, s.seq,
        t.planned_arrival_at <= t.latest_arrival_at, t.departure_at > now())
        from public.bookings as b join public.trips as t on t.id = b.trip_id
        join public.trip_stops as s on s.id = b.pickup_stop_id
        where b.trip_id = '${TODAY}' and b.passenger_id = '${MAYA}'`),
    ).toEqual(['confirmed', 'Kaslik exit', 1, 'Kaslik exit', 1, true, true]);
  });

  it('DS-08: Maya’s completed ride with a generated driver has a driver message that asks for cash', () => {
    expect(
      seeded(`select json_build_object(
        'driver', t.driver_id::text, 'status', b.status,
        'cash', (select count(*) from public.messages as m join public.conversations as c on c.id = m.conversation_id
                 where c.booking_id = b.id and m.sender_id = b.driver_id and m.body ilike '%cash%'))
        from public.bookings as b join public.trips as t on t.id = b.trip_id
        where b.trip_id = '${MAYA_RIDE}' and b.passenger_id = '${MAYA}'`),
    ).toEqual({ driver: RAMI, status: 'completed', cash: 1 });
  });

  it('IE2 series: Karim’s S1 and his return are made by the job, none on a Monday morning, none clashing', () => {
    // Which weekdays fall in the 7-day horizon, which a holiday skips (the break of 24 Dec to 3 Jan) and which a clash
    // with T1, T2 or today's trip skips, depends on the day of the reset: every candidate date is accounted for.
    expect(seriesProblems(new Date())).toEqual([]);
  });

  it('IE2 and DS-02, for a reset on each of the next 28 days, morning, evening and just before midnight (every weekday, and the break of 24 Dec to 3 Jan while it is ahead)', () => {
    // Every weekday, and whatever the horizon reaches: the same checks as the test above. The clock is the reset
    // instant given to the seed and the job; a reset in the past is not tried, since the database's own `now()`
    // rules the requests the seed makes (a request window that has closed refuses them). Pure dates of the plan,
    // every day of the break included, are in seed.test.ts.
    const first = Date.parse(`${beirutClock(new Date().toISOString()).date}T00:00:00Z`);
    const failures: string[] = [];
    for (let day = first; day < first + 28 * 86_400_000; day += 86_400_000) {
      const date = new Date(day).toISOString().slice(0, 10);
      for (const hour of ['04:00', '19:00', '21:58']) {
        // 06:00, 21:00 and 23:58 in Beirut (UTC+2 in winter): before and after the 07:25 commutes, and in the last
        // minutes of the day, when today's trip (480 s after the reset) already leaves on the next day.
        const now = new Date(Math.max(Date.parse(`${date}T${hour}:00Z`), Date.now()));
        for (const problem of seriesProblems(now))
          failures.push(`${now.toISOString()}: ${problem}`);
      }
    }
    expect(failures).toEqual([]);
  }, 300_000);

  it('IE2 consents: every seeded driver holds the current live-location notice, so the series and Start trip can run', () => {
    expect(
      seeded(`select json_build_object(
        'drivers', (select count(distinct driver_id) from public.trips),
        'with_consent', (select count(distinct t.driver_id) from public.trips as t
                         where private.has_consent(t.driver_id, 'live_location', private.consent_version('live_location'))),
        'karim', private.has_consent('${KARIM}', 'live_location', 'live_location@v2'))`),
    ).toMatchObject({ karim: true, with_consent: 16 });
  });

  it('IE2 reports: one open cash complaint with its chat, RP1 and one more in review for Lina, one dismissed; none on Maya’s past driver', () => {
    expect(
      seeded(`select json_build_object(
        'by_state', (select json_object_agg(status, n) from (select status, count(*) as n from public.reports group by 1) as x),
        'cash', (select r.evidence -> 'messages' @> '[{"sender": "target"}]'::jsonb and exists (
                   select 1 from jsonb_array_elements(r.evidence -> 'messages') as m where m ->> 'body' ilike '%cash%')
                 from public.reports as r where r.category = 'asked_for_cash_or_fare'),
        'held', (select count(*) from public.conversations where legal_hold),
        'review_to_lina', (select count(*) from public.reports as r join public.profiles as p on p.id = r.assigned_to
                           where r.status = 'in_review' and p.first_name = 'Lina'),
        'closed_ok', (select bool_and(closed_by is not null and resolution_reason is not null)
                      from public.reports where status = 'dismissed'),
        'about_us', (select count(*) from public.reports where target_user_id in ('${KARIM}', '${MAYA}') or reporter_id = '${MAYA}'), -- RP1 only
        'about_rami', (select count(*) from public.reports where target_user_id = '${RAMI}'),
        'audited', (select count(*) from private.audit_log where action in ('report.create', 'report.assign', 'report.dismiss')))`),
    ).toEqual({
      by_state: { open: 1, in_review: 2, dismissed: 1 },
      cash: true,
      held: 4,
      review_to_lina: 2,
      closed_ok: true,
      about_us: 1,
      about_rami: 0,
      audited: 8,
    });
  });

  it('IE2 dispute: one open passenger no-show contest, with its reason, the booking disputed and the mark frozen', () => {
    expect(
      seeded(`select json_build_object(
        'disputes', (select json_agg(json_build_object('subject', d.subject, 'status', d.status, 'reason', d.reason_code,
                      'role', d.opened_role, 'booking', b.status, 'mark', r.status, 'open', d.window_ends_at > now()))
                     from public.disputes as d join public.bookings as b on b.id = d.booking_id
                     join public.reliability_events as r on r.id = d.reliability_event_id),
        'confirmed_mark', (select json_agg(json_build_object('user', user_id::text, 'booking', b.status))
                           from public.reliability_events as r join public.bookings as b on b.id = r.booking_id
                           where r.kind = 'no_show' and r.status = 'confirmed'),
        'lea_verified', private.is_verified('${LEA}'),
        'invariants', (select private.job_core_invariants(now())))`),
    ).toEqual({
      disputes: [
        {
          subject: 'passenger_no_show',
          status: 'open',
          reason: 'other_side_absent',
          role: 'passenger',
          booking: 'disputed',
          mark: 'disputed',
          open: true,
        },
      ],
      confirmed_mark: [{ user: LEA, booking: 'no_show' }],
      lea_verified: true,
      invariants: 0,
    });
  });

  it('IE3 marks: one pending late arrival with no dispute, measured by the database, and a late cancellation by a passenger and by a driver', () => {
    expect(
      seeded(`select json_build_object(
        'late_arrival', (select json_agg(json_build_object('role', r.role, 'status', r.status, 'minutes', r.minutes_late,
                           'open_hours', round(extract(epoch from r.contest_until - now()) / 3600),
                           'band', t.late_status, 'trip_late_s', t.late_by_s,
                           'seat_late_s', (select max(b.late_by_s) from public.bookings as b where b.trip_id = t.id),
                           'disputes', (select count(*) from public.disputes as d where d.reliability_event_id = r.id),
                           'told', (select count(*) from public.notifications as n where n.type = 'late_arrival.marked')))
                         from public.reliability_events as r join public.trips as t on t.id = r.trip_id
                         where r.kind = 'late_arrival'),
        'late_cancels', (select json_agg(json_build_object('role', r.role, 'status', r.status, 'lead_s', r.lead_s,
                           'seat', b.status, 'seat_late', b.late_cancel, 'seat_lead_s', b.cancel_lead_s,
                           'trip', t.status, 'trip_late', t.late_cancel, 'code', t.cancel_reason_code) order by r.role)
                         from public.reliability_events as r join public.trips as t on t.id = r.trip_id
                         join public.bookings as b on b.trip_id = t.id and b.status in ('cancelled_by_passenger', 'cancelled_by_driver')
                         where r.kind = 'late_cancel'),
        'karim_marks', (select count(*) from public.reliability_events where user_id = '${KARIM}'),
        -- the seat ended when the car arrived, and what followed the arrival moves with it
        'seat_at_arrival', (select bool_and(b.completed_at = e.received_at) from public.bookings as b
                            join public.arrival_events as e on e.booking_id = b.id and e.kind = 'arrived'
                            join public.trips as t on t.id = b.trip_id where t.late_status = 'half' and b.status = 'completed'),
        'verified_at_arrival', (select bool_and(p.verified_at = b.completed_at) from public.bookings as b
                                join public.trips as t on t.id = b.trip_id
                                join public.profiles as p on p.id in (b.passenger_id, t.driver_id)
                                where t.late_status = 'half' and b.status = 'completed'),
        'chat_ends_at_arrival', (select bool_and((select max(m.created_at) from public.messages as m where m.conversation_id = c.id) >= b.completed_at)
                                 from public.conversations as c join public.bookings as b on b.id = c.booking_id
                                 join public.trips as t on t.id = b.trip_id where t.late_status = 'half' and b.status = 'completed'),
        'seats_ok', (select bool_and(t.seats_booked = (select count(*) from public.bookings as b
                       where b.trip_id = t.id and b.status in ('confirmed', 'boarded'))) from public.trips as t),
        'invariants', (select private.job_core_invariants(now())))`),
    ).toEqual({
      late_arrival: [
        {
          role: 'driver',
          status: 'pending',
          minutes: 9,
          open_hours: 24, // the standard window, not the demo profile's minutes
          band: 'half',
          trip_late_s: 540,
          seat_late_s: 540,
          disputes: 0,
          told: 2,
        },
      ],
      late_cancels: [
        {
          role: 'driver',
          status: 'confirmed',
          lead_s: 5400,
          seat: 'cancelled_by_driver',
          seat_late: true,
          seat_lead_s: 5400,
          trip: 'cancelled',
          trip_late: true,
          code: 'car_problem',
        },
        {
          role: 'passenger',
          status: 'confirmed',
          lead_s: 5400,
          seat: 'cancelled_by_passenger',
          seat_late: true,
          seat_lead_s: 5400,
          trip: 'completed',
          trip_late: null,
          code: null,
        },
      ],
      seat_at_arrival: true,
      verified_at_arrival: true,
      chat_ends_at_arrival: true,
      karim_marks: 0, // Léa's no-show of IE2 is on his trip but hers, and none of the new marks is his
      seats_ok: true,
      invariants: 0,
    });
  });

  it('B76 ratings: 8 rows, 6 revealed, and Karim’s average is what others would be shown', () => {
    expect(
      seeded(`select json_build_object(
        'rows', (select count(*) from public.ratings),
        'revealed', (select count(revealed_at) from public.ratings),
        'karim', (select json_build_object('count', pp.public_rating_count, 'average', pp.public_rating_avg)
                  from public.profile_private as pp join public.profiles as p on p.id = pp.user_id
                  where p.first_name = 'Karim' and p.last_name = 'Haddad'))`),
    ).toEqual({ rows: 8, revealed: 6, karim: { count: 3, average: 4.67 } });
  });

  it('B46: the Overview shows the seed’s known report and contest counts, per campus too (06 §9.2)', () => {
    const session = '5e550000-0000-4000-8000-000000000001';
    // Lina, the seeded moderator, with a second factor and a sign-in made now (private.require_staff).
    const out = seeded(`insert into private.session_sso (session_id, user_id, sso_at)
select '${session}', user_id, now() from public.user_roles where role = 'moderator';
insert into auth.sessions (id, user_id) select '${session}', user_id from public.user_roles where role = 'moderator';
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
select gen_random_uuid(), user_id, 'overview check', 'totp', 'verified', now(), now() from public.user_roles where role = 'moderator';
select set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated', 'aal', 'aal2',
  'session_id', '${session}')::text, true) from public.user_roles where role = 'moderator';
set local role authenticated;
with every as (select public.admin_overview() as dto),
one as (select c.code, public.admin_overview(c.id) as dto from public.campuses as c where c.active)
select json_build_object(
  'reports', (select (dto -> 'reports') - 'oldest_open_at' from every),
  'contests', (select dto -> 'contests' from every),
  'reports_by_campus', (select json_object_agg(code, dto -> 'reports' -> 'queue_total') from one
                        where dto -> 'reports' ->> 'queue_total' <> '0'),
  'contests_by_campus', (select json_object_agg(code, dto -> 'contests' -> 'open') from one
                         where dto -> 'contests' ->> 'open' <> '0'),
  'campuses', (select jsonb_array_length(dto -> 'campuses') from every),
  'rows_differing', (select count(*) from one
                     where jsonb_array_length(one.dto -> 'campuses') <> 1 or one.dto -> 'campuses' -> 0 ->> 'code' <> one.code
                       or not (select dto -> 'campuses' from every) @> (one.dto -> 'campuses')))`);
    expect(out).toEqual({
      reports: {
        open_unassigned: 1,
        assigned_to_me: 2,
        escalated: 0,
        queue_total: 3,
        overdue: 0,
      },
      contests: { open: 1, overdue: 0 },
      reports_by_campus: { CFDSS: 1, CIS: 1, CST: 1 },
      contests_by_campus: { CFDSS: 1 },
      campuses: 9,
      rows_differing: 0,
    });
  });
});
