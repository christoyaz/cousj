// The rest of the demo seed's matching layer and its history (design 02 §14.4 "Matching", "Trip day",
// "Notifications"; B23 part 2): the passenger pins and the invites of supabase/seed/demo-extras.json, T0's trip day,
// and an inbox row for each seeded seat and invite. It runs after the other layers, in the same transaction.
// Fictitious people only.
import { read } from '../checks/lib/repo.ts';
import {
  addDays,
  beirutClock,
  beirutDate,
  beirutInstant,
  lit,
  pointNamed,
  rows,
  type DemoPlan,
  type PlanTrip,
} from './seed.ts';
import { ridesPlan } from './seed-rides.ts';

type Status = 'open' | 'matched' | 'expired';
type Direction = PlanTrip['direction'];

interface PinSpec {
  passenger: string;
  point: string;
  status: Status;
  trip?: string;
  booking?: boolean;
  campus?: string;
  direction?: Direction;
  weekday?: number;
  day?: number;
  time?: string;
}

interface ExtrasData {
  pins: PinSpec[];
  invites: { trip: string; passenger: string }[];
  tripDay: string;
}

export interface PlanPin {
  id: string;
  passenger: string;
  campus: string;
  direction: Direction;
  date: string;
  time: string;
  neededAt: string;
  expiresAt: string;
  label: string;
  point: [number, number];
  status: Status;
  bookingId: string | null;
  createdAt: string;
}

export interface PlanInvite {
  id: string;
  trip: string;
  passenger: string;
  pinId: string;
  expiresAt: string;
}

export interface ExtrasPlan {
  pins: PlanPin[];
  invites: PlanInvite[];
}

const extras = JSON.parse(read('supabase/seed/demo-extras.json')) as ExtrasData;
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

const tripOf = (plan: DemoPlan, key: string): PlanTrip => {
  const found = plan.trips.find((t) => t.key === key);
  if (found === undefined) throw new Error(`demo extras: no trip ${key}`);
  return found;
};

/** The date and time a pin asks for: its trip's, the next such weekday still ahead, or a day counted from the reset. */
function neededOf(
  spec: PinSpec,
  plan: DemoPlan,
  now: Date,
): { date: string; time: string; at: Date } {
  if (spec.trip !== undefined) {
    const t = tripOf(plan, spec.trip);
    // To a campus the passenger names the arrival, from one the departure (02 §6.4: time_kind).
    const clock = beirutClock(
      t.direction === 'to_campus' ? (t.latestArrivalAt ?? t.plannedArrivalAt) : t.departureAt,
    );
    return { date: clock.date, time: clock.time, at: beirutInstant(clock.date, clock.time) };
  }
  const time = spec.time ?? '';
  const today = beirutDate(now);
  if (spec.day !== undefined) {
    const date = addDays(today, spec.day);
    return { date, time, at: beirutInstant(date, time) };
  }
  for (let n = 0; n <= 7; n += 1) {
    const date = addDays(today, n);
    const at = beirutInstant(date, time);
    if (beirutClock(at.toISOString()).weekday === spec.weekday && at.getTime() - MIN_MS > +now) {
      return { date, time, at };
    }
  }
  throw new Error(`demo extras: no day ahead for ${spec.passenger}'s pin`);
}

export function extrasPlan(plan: DemoPlan, now: Date): ExtrasPlan {
  const { bookings } = ridesPlan(plan, now);
  const pins = extras.pins.map((spec, i): PlanPin => {
    const trip = spec.trip === undefined ? undefined : tripOf(plan, spec.trip);
    // Rana's "next Wednesday" can be a few seconds past the 7-day horizon on a Wednesday just after 17:29; the app
    // could not post such a pin then, and no scene uses it.
    const needed = neededOf(spec, plan, now);
    const booking = spec.booking
      ? bookings.find((b) => b.trip === spec.trip && b.passenger === spec.passenger)
      : undefined;
    if (spec.booking && booking === undefined) {
      throw new Error(`demo extras: ${spec.passenger} holds no seat on ${String(spec.trip)}`);
    }
    return {
      id: `d3500000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      passenger: spec.passenger,
      campus: trip?.campus ?? spec.campus ?? '',
      direction: trip?.direction ?? spec.direction ?? 'to_campus',
      date: needed.date,
      time: needed.time,
      neededAt: needed.at.toISOString(),
      // Posted a day before the time it asks for, never after the reset, and before the seat that matched it.
      createdAt: new Date(
        booking === undefined
          ? Math.min(needed.at.getTime() - DAY_MS, +now - MIN_MS)
          : Date.parse(booking.confirmedAt) - 60 * MIN_MS,
      ).toISOString(),
      // The demo profile's request.expiry_before_departure: one minute.
      expiresAt: new Date(needed.at.getTime() - MIN_MS).toISOString(),
      label: spec.point,
      point: pointNamed(spec.point),
      status: spec.status,
      bookingId: booking?.id ?? null,
    };
  });
  const invites = extras.invites.map((spec, i): PlanInvite => {
    const t = tripOf(plan, spec.trip);
    const pin = pins.find((p) => p.passenger === spec.passenger && p.status === 'open');
    if (pin === undefined) throw new Error(`demo extras: ${spec.passenger} has no open pin`);
    return {
      id: `d3600000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      trip: spec.trip,
      passenger: spec.passenger,
      pinId: pin.id,
      expiresAt: new Date(
        Math.min(Date.parse(t.departureAt) - MIN_MS, Date.parse(pin.expiresAt)),
      ).toISOString(),
    };
  });
  return { pins, invites };
}

export function extrasSql(plan: DemoPlan, now: Date): string {
  const { pins, invites } = extrasPlan(plan, now);
  const sub = (username: string): string =>
    lit(plan.members.find((m) => m.username === username)?.sub ?? '');
  const t0 = tripOf(plan, extras.tripDay);
  const seeded = lit(now.toISOString());
  const out: string[] = [];
  out.push(`-- The passenger pins (B23 part 2).
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, status, matched_booking_id, expires_at, created_at)
select v.id::uuid, v.passenger::uuid, c.id, v.direction::public.trip_direction, v.pin::extensions.geography, v.label,
  (case when v.direction = 'to_campus' then 'arrive_by' else 'depart_at' end)::public.time_kind, v.day::date,
  v.at::time, v.needed::timestamptz, v.status::public.passenger_request_status, v.booking::uuid,
  v.expires::timestamptz, v.created::timestamptz
from (values
${rows(
  pins.map((p) => [
    lit(p.id),
    sub(p.passenger),
    lit(p.campus),
    lit(p.direction),
    lit(`SRID=4326;POINT(${String(p.point[0])} ${String(p.point[1])})`),
    lit(p.label),
    lit(p.date),
    lit(p.time),
    lit(p.neededAt),
    lit(p.status),
    lit(p.bookingId),
    lit(p.expiresAt),
    lit(p.createdAt),
  ]),
)}
) as v (id, passenger, campus, direction, pin, label, day, at, needed, status, booking, expires, created)
join public.campuses as c on c.code = v.campus;
`);
  // The two demo scenes' home points (02 S0-124b): the start and the pickup open pre-filled (demo script §8.2 (5)).
  const [lon, lat] = pointNamed('Kaslik exit');
  out.push(`-- The home points (B26).
insert into private.home_points (user_id, location)
select v.id::uuid, v.location::extensions.geography
from (values
${rows(
  ['karim.haddad', 'maya.khoury'].map((name) => [
    sub(name),
    lit(`SRID=4326;POINT(${String(lon)} ${String(lat)})`),
  ]),
)}
) as v (id, location);
`);
  // As create_invite leaves one (03 §4.5), without its route quote: no point, the pin's area as the label (S0-96).
  out.push(`-- The invites (B23 part 2).
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_label,
  status, expires_at, created_at)
select v.id::uuid, 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id,
  coalesce(private.point_area(p.pin) ->> 'locality', '—'), 'pending',
  least(v.expires::timestamptz, ${seeded}::timestamptz
    + make_interval(hours => (private.setting('request.ttl') #>> '{}')::integer)), ${seeded}::timestamptz
from (values
${rows(invites.map((i) => [lit(i.id), lit(tripOf(plan, i.trip).id), lit(i.pinId), lit(i.expiresAt)]))}
) as v (id, trip, pin, expires)
join public.trips as t on t.id = v.trip::uuid
join public.passenger_requests as p on p.id = v.pin::uuid;
`);
  // 02 §14.4 "Trip day", as start_trip, start_live_session and report_arrival leave it: the driver started before
  // the departure and shared until the campus, and the geofence saw the arrival, at the trip and at each seat. The
  // session needs the published notice (as seed-series.ts): without one there is no consent to record.
  const started = lit(new Date(Date.parse(t0.departureAt) - 2 * MIN_MS).toISOString());
  const arrived = lit(t0.plannedArrivalAt);
  const arrivalId = lit('d3800000-0000-4000-8000-000000000001');
  out.push(`-- ${extras.tripDay}'s trip day (B23 part 2). No position is stored, here or anywhere.
-- Started before departure, so it went through boarding; completed by the job once the contest window had passed.
update public.trips set driver_started_at = ${started}::timestamptz, started_at = ${started}::timestamptz,
  boarding_at = departure_at - make_interval(mins => (private.setting('trip.boarding_lead') #>> '{}')::integer),
  arrived_at = ${arrived}::timestamptz,
  completed_at = ${arrived}::timestamptz
    + make_interval(mins => (private.setting('contest.window') #>> '{}')::integer),
  arrival_source = 'geofence'
where id = ${lit(t0.id)};
update public.bookings set arrival_source = 'geofence' where trip_id = ${lit(t0.id)} and status = 'completed';
insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at, ended_at, end_reason)
select 'd3700000-0000-4000-8000-000000000001', t.id, t.driver_id, private.consent_version('live_location'),
  ${started}::timestamptz,
  least(t.latest_arrival_at + interval '30 minutes', ${started}::timestamptz + interval '2 hours'),
  ${arrived}::timestamptz, 'campus_reached'
from public.trips as t where t.id = ${lit(t0.id)} and private.consent_version('live_location') is not null;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, evidence, late_by_s,
  received_at)
select t.id, s.booking_id, 'arrived', 'geofence', t.driver_id, ${arrivalId}::uuid, '{"dwell_s": 60}',
  case when s.booking_id is null then 0 end,
  ${arrived}::timestamptz
from public.trips as t
cross join lateral (
  select null::uuid as booking_id
  union all select b.id from public.bookings as b where b.trip_id = t.id and b.status = 'completed'
) as s
where t.id = ${lit(t0.id)};
select private.evaluate_late(${lit(t0.id)}::uuid, ${seeded}::timestamptz);
`);
  // 02 §14.4 "Notifications". Written as rows, not through the notification service, so nothing is queued for a push. The
  // history is read; only the new invites are unread, and they go to members no scene signs in as. The pending
  // requests have their rows already, from create_ride_request.
  out.push(`-- The inbox (B23 part 2): a row for each seeded seat (both sides) and each invite.
insert into public.notifications (user_id, type, ctx, dedupe_key, read_at, created_at)
select case e.type when 'request.created' then b.driver_id else b.passenger_id end, e.type,
  jsonb_build_object('request_id', r.id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
    'departure_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    || case e.type when 'request.accepted' then jsonb_build_object('booking_id', b.id) else '{}'::jsonb end,
  'seed:' || e.type || ':' || b.id, ${seeded}::timestamptz,
  case e.type when 'request.created' then r.created_at else b.confirmed_at end
from public.bookings as b
join public.ride_requests as r on r.id = b.ride_request_id
join public.trips as t on t.id = b.trip_id
cross join (values ('request.created'), ('request.accepted')) as e (type);
insert into public.notifications (user_id, type, ctx, dedupe_key, created_at)
select r.passenger_id, 'invite.created',
  jsonb_build_object('request_id', r.id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
    'departure_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  'seed:invite.created:' || r.id, r.created_at
from public.ride_requests as r join public.trips as t on t.id = r.trip_id
where r.kind = 'invite';
`);
  return out.join('\n');
}
