// The campus sweep on the emulator (09 §4.5, §4.8; B47; `--suite sweep` of maestro-run.ts): find-01 once per active
// campus of the `campuses` table, against the seeded local stack. No campus is named here: the campuses, and for each
// the trip to find, are read from the database, and the flow is told that trip's day, arrival time, driver and
// starting common spot. A campus with no such trip fails the sweep. Linux, local stack only.

export const SWEEP_FLOW = 'find/search-request.yaml';
const PASSENGER = 'rana.nassar';

const WINDOW = (bound: 'start' | 'end') =>
  `(private.setting('trip.local_time_window') ->> '${bound}')::time`;
/** Whether an instant's Beirut time, to the minute, is one a search may ask for (the setting trip.local_time_window). */
const inWindow = (instant: string) =>
  `date_trunc('minute', ${instant} at time zone 'Asia/Beirut')::time between ${WINDOW('start')} and ${WINDOW('end')}`;

/**
 * Whether trip `t` is one the sweep can search for: later than today, on a day chip, inside the publish horizon, and
 * arriving at a time of day the search accepts (the sweep searches by arrival time).
 */
const FINDABLE = `t.direction = 'to_campus' and t.status = 'scheduled' and not t.is_full
    and (t.departure_at at time zone 'Asia/Beirut')::date
      between (now() at time zone 'Asia/Beirut')::date + 1 and (now() at time zone 'Asia/Beirut')::date + 7
    and t.latest_arrival_at <= private.publish_horizon_end(now())
    and ${inWindow('t.latest_arrival_at')}
    and t.driver_id <> me.id
    and not exists (select 1 from public.bookings as b where b.trip_id = t.id and b.passenger_id = me.id)
    and not exists (select 1 from public.ride_requests as r where r.trip_id = t.id and r.passenger_id = me.id)
    and not exists (select 1 from public.blocks as k
      where (k.blocker_id, k.blocked_id) in ((me.id, t.driver_id), (t.driver_id, me.id)))`;
const ME = `select id from public.profiles where is_demo and first_name = 'Rana' and last_name = 'Nassar'`;

/**
 * Run after the reset, before SWEEP_SQL. The seed dates its trips from the clock, so at some hours a campus's only trip
 * leaves today, lies past the horizon (CSH's Wednesday one) or arrives outside the search's time window (TODAY's, after
 * a reset in the day's last minutes): such a campus gets a copy of its newest trip two or more days out, arriving at the
 * same time of day, or at 09:00 when that is outside the window. Local test data only.
 */
export const SWEEP_PREPARE_SQL = `do $sweep$
declare
  v_campus uuid;
  v_shift interval;
  v_trip uuid;
begin
  for v_campus in select c.id from public.campuses as c where c.active and not exists (
      select 1 from public.trips as t, (${ME}) as me where t.campus_id = c.id and ${FINDABLE}) loop
    for v_days in 2..6 loop
      begin
        -- Seconds only, no days: adding days to an instant would follow the session's time zone across a clock change.
        select make_interval(secs => extract(epoch from (((((now() at time zone 'Asia/Beirut')::date + v_days)
          + case when ${inWindow('t.latest_arrival_at')}
              then (t.latest_arrival_at at time zone 'Asia/Beirut')::time else time '09:00' end)
          at time zone 'Asia/Beirut') - t.latest_arrival_at))) into v_shift
        from public.trips as t where t.campus_id = v_campus and t.direction = 'to_campus' and t.status = 'scheduled'
        order by t.departure_at desc limit 1;
        insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
          departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line,
          route_distance_m, route_duration_s, base_distance_m, base_duration_s, route_version, route_status)
        select ((t.departure_at + v_shift) at time zone 'Asia/Beirut')::date, t.driver_id, t.campus_id, t.direction, t.home_pin,
          t.home_label, t.departure_at + v_shift, t.latest_arrival_at + v_shift, t.planned_arrival_at + v_shift,
          t.window_end_at + v_shift, t.seats_total, t.route_line, t.route_distance_m, t.route_duration_s,
          t.base_distance_m, t.base_duration_s, t.route_version, t.route_status
        from public.trips as t where t.campus_id = v_campus and t.direction = 'to_campus' and t.status = 'scheduled'
        order by t.departure_at desc limit 1
        returning id into v_trip;
        -- A trip to a campus has two stops at least, the driver's start then the campus (02 §6.3.4): without them
        -- the app cannot read the search's answer.
        insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at)
        select t.id, s.seq, s.kind::public.stop_kind, case when s.seq = 0 then t.driver_id end,
          case when s.seq = 0 then t.home_pin else c.location end,
          case when s.seq = 0 then t.home_label else c.short_name end,
          case when s.seq = 0 then t.departure_at else t.planned_arrival_at end
        from public.trips as t
        join public.campuses as c on c.id = t.campus_id
        cross join (values (0::smallint, 'origin'), (1::smallint, 'destination')) as s (seq, kind)
        where t.id = v_trip;
        exit;
      exception when exclusion_violation then
        null; -- the driver is already out then: the next day
      end;
    end loop;
  end loop;
end
$sweep$;`;

/**
 * One line of JSON: each active campus with the first findable trip to it that the passenger can ask for a seat on, and the common spot it starts from (nulls when there is none).
 */
export const SWEEP_SQL = `with me as (${ME})
select coalesce(jsonb_agg(jsonb_build_object('campus', c.code, 'trip', t.id, 'driver', t.driver,
    'day', t.day, 'time', t.time, 'place', s.name, 'verified', coalesce(t.verified, false)) order by c.code), '[]'::jsonb)
from public.campuses as c
left join lateral (
  select t.id, t.home_pin, p.first_name || ' ' || p.last_name as driver,
    (t.departure_at at time zone 'Asia/Beirut')::date as day,
    to_char(t.latest_arrival_at at time zone 'Asia/Beirut', 'HH24:MI') as time,
    private.is_verified(t.driver_id) as verified
  from public.trips as t
  join public.profiles as p on p.id = t.driver_id
  cross join me
  where t.campus_id = c.id and ${FINDABLE}
  order by t.departure_at, t.id limit 1) as t on true
left join lateral (
  select p.name from public.places as p
  where p.active and p.kind <> 'campus_gate' and extensions.st_dwithin(p.location, t.home_pin, 100)
  order by extensions.st_distance(p.location, t.home_pin), p.id limit 1) as s on true
where c.active;`;

export interface SweepRow {
  campus: string;
  trip: string | null;
  driver: string | null;
  /** yyyy-mm-dd, Beirut. */
  day: string | null;
  /** HH:MM, Beirut: the trip's latest arrival. */
  time: string | null;
  /** The name of the common spot the trip starts from, as the pin picker lists it. */
  place: string | null;
  verified: boolean;
}

const fail = (message: string): never => {
  throw new Error(`campus sweep: ${message}`);
};

export function parseSweepRows(json: string): SweepRow[] {
  const rows = JSON.parse(json) as SweepRow[];
  if (rows.length === 0) fail('there is no active campus (is the stack seeded?)');
  // The server's own shape of a code (admin_upsert_campus).
  if (!rows.every((r) => /^[A-Z]{2,6}(-[A-Z]{2,4})?$/.test(r.campus))) fail('a campus code');
  return rows;
}

export function sweepFlows(rows: readonly SweepRow[]): { file: string; tags: string[] }[] {
  return rows.map((r) => ({ file: `${SWEEP_FLOW}#${r.campus}`, tags: ['sweep'] }));
}

export function splitSweepFile(file: string): { path: string; campus?: string } {
  const [path = file, campus] = file.split('#');
  return campus === undefined ? { path } : { path, campus };
}

/** A later day's chip, as lib/time writes it; the app names the first day after today "Tomorrow". */
function dayChip(day: string, now: Date): string {
  const tomorrow = new Date(
    `${now.toLocaleDateString('en-CA', { timeZone: 'Asia/Beirut' })}T12:00Z`,
  );
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  if (tomorrow.toISOString().startsWith(day)) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(`${day}T12:00Z`))
    .replace(/^(\w+),? /, '$1,? ');
}

export function sweepEnv(row: SweepRow, now: Date): Record<string, string> {
  const { campus, trip, driver, day, time, place } = row;
  if (trip === null || driver === null || day === null || time === null)
    return fail(`${campus} has no trip to find`);
  if (place === null) return fail(`${campus}'s trip starts at no common spot`);
  const [hour = '', minute = ''] = time.split(':');
  return {
    PERSONA_USERNAME: PASSENGER,
    CAMPUS_CODE: campus,
    SEARCH_DAY: dayChip(day, now),
    SEARCH_HOUR: hour,
    SEARCH_MINUTE: minute,
    DRIVER_NAME: driver,
    PIN_PLACE: place.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    DRIVER_VERIFIED: row.verified ? 'yes' : 'no',
  };
}
