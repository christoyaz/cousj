// The late marks of the demo seed (design 02 §14.4 "Marks", demo script DS-10; B23 IE3), from
// supabase/seed/demo-marks.json: the one pending late arrival, a passenger's late cancellation and a driver's.
// The lateness is measured by the database (private.evaluate_late reads the arrival the seed stores, as the trip
// day does), and each seat is ended by private.end_booking, the function the cancels use, so no state column is
// written by hand. The mark rows a cancel leaves are the two it inserts. Fictitious people only.
import { read } from '../checks/lib/repo.ts';
import { lit, rows, type DemoPlan } from './seed.ts';
import { pickupOn } from './seed-rides.ts';

interface LateCancelSpec {
  who: 'passenger' | 'driver';
  trip: string;
  passenger: string;
  pickup: string;
  leadMin: number;
  reasonCode?: string;
  reasonText?: string;
}

const data = JSON.parse(read('supabase/seed/demo-marks.json')) as {
  lateArrival: { trip: string; lateMin: number };
  lateCancels: LateCancelSpec[];
};
const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;

export interface MarksPlan {
  lateArrival: {
    trip: string;
    lateByS: number;
    arrivedAt: string;
    eventId: string;
  };
  lateCancels: {
    who: 'passenger' | 'driver';
    trip: string;
    passenger: string;
    pickup: { label: string; lon: number; lat: number; offsetS: number };
    leadS: number;
    cancelledAt: string;
    confirmedAt: string;
    reasonCode: string | null;
    reasonText: string | null;
    id: string;
    requestId: string;
  }[];
}

export function marksPlan(plan: DemoPlan, now: Date): MarksPlan {
  const trip = (key: string) => {
    const found = plan.trips.find((t) => t.key === key);
    if (found === undefined) throw new Error(`demo marks: no trip ${key}`);
    return found;
  };
  const late = trip(data.lateArrival.trip);
  if (late.latestArrivalAt === null) throw new Error(`demo marks: ${late.key} has no promise`);
  const lateByS = data.lateArrival.lateMin * 60;
  return {
    lateArrival: {
      trip: late.key,
      lateByS,
      arrivedAt: new Date(Date.parse(late.latestArrivalAt) + lateByS * 1000).toISOString(),
      eventId: 'd4500000-0000-4000-8000-000000000001',
    },
    lateCancels: data.lateCancels.map((c, i) => {
      const t = trip(c.trip);
      const p = pickupOn(t, c.pickup);
      const departure = Date.parse(t.departureAt);
      return {
        who: c.who,
        trip: c.trip,
        passenger: c.passenger,
        pickup: { label: c.pickup, lon: p.lon, lat: p.lat, offsetS: p.offsetS },
        leadS: c.leadMin * 60,
        cancelledAt: new Date(departure - c.leadMin * MIN_MS).toISOString(),
        // The seat was taken well before the cancel (and before the reset, whatever the trip's day).
        confirmedAt: new Date(
          Math.min(departure - 30 * HOUR_MS, now.getTime() - HOUR_MS),
        ).toISOString(),
        reasonCode: c.reasonCode ?? null,
        reasonText: c.reasonText ?? null,
        id: `d3300000-0000-4000-8000-${String(201 + i).padStart(12, '0')}`,
        requestId: `d3100000-0000-4000-8000-${String(201 + i).padStart(12, '0')}`,
      };
    }),
  };
}

export function marksSql(plan: DemoPlan, now: Date): string {
  const { lateArrival, lateCancels } = marksPlan(plan, now);
  const trip = (key: string) => plan.trips.find((t) => t.key === key);
  const sub = (username: string): string =>
    plan.members.find((m) => m.username === username)?.sub ?? '';
  const tripId = (key: string): string => trip(key)?.id ?? '';
  const out: string[] = [];
  out.push(`-- The pending late arrival (B23 IE3): the driver's arrival after the promise, at the trip and at each completed
-- seat, then the database's own measure (03 §3.10): the trip's late band, the seats' late time and the driver's mark.
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
select t.id, null, 'arrived', 'driver_tap', t.driver_id, ${lit(lateArrival.eventId)}::uuid, ${lit(lateArrival.arrivedAt)}::timestamptz
from public.trips as t where t.id = ${lit(tripId(lateArrival.trip))}::uuid;
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
select b.trip_id, b.id, 'arrived', 'driver_tap', b.driver_id, ${lit(lateArrival.eventId)}::uuid, ${lit(lateArrival.arrivedAt)}::timestamptz
from public.bookings as b where b.trip_id = ${lit(tripId(lateArrival.trip))}::uuid and b.status = 'completed';
select private.evaluate_late(${lit(tripId(lateArrival.trip))}::uuid, ${lit(now.toISOString())}::timestamptz);
-- The seat ended when the car arrived, not at the planned arrival the rides layer used: its completion, the Verified
-- stamp it earned and the after-arrival chat lines move to the arrival (as complete_booking would have written them).
create temp table demo_late_seat (id uuid, old timestamptz) on commit drop;
insert into demo_late_seat select b.id, b.completed_at from public.bookings as b
where b.trip_id = ${lit(tripId(lateArrival.trip))}::uuid and b.status = 'completed';
update public.bookings as b set completed_at = ${lit(lateArrival.arrivedAt)}::timestamptz
from demo_late_seat as v where b.id = v.id;
update public.profiles as p set verified_at = ${lit(lateArrival.arrivedAt)}::timestamptz
where p.verified_at in (select old from demo_late_seat)
  and p.id in (select b.passenger_id from public.bookings as b join demo_late_seat as v on v.id = b.id
               union select b.driver_id from public.bookings as b join demo_late_seat as v on v.id = b.id);
update public.messages as m set created_at = m.created_at + (${lit(lateArrival.arrivedAt)}::timestamptz - v.old)
from public.conversations as c join demo_late_seat as v on v.id = c.booking_id
where m.conversation_id = c.id and m.created_at >= v.old;
update public.conversations as c set last_message_at = m.last, driver_read_at = m.last, passenger_read_at = m.last
from (select conversation_id, max(created_at) as last from public.messages group by conversation_id) as m
where m.conversation_id = c.id and c.booking_id in (select id from demo_late_seat);
-- The demo profile shortens the contest window to minutes (for the live scenes), after which the contest job would
-- confirm the mark; this one is a seeded state to find pending, so it keeps the standard 24 hours from the reset.
update public.reliability_events as r set contest_until = ${lit(now.toISOString())}::timestamptz + interval '24 hours'
where r.kind = 'late_arrival' and r.trip_id = ${lit(tripId(lateArrival.trip))}::uuid and r.status = 'pending';
`);
  out.push(`-- The late cancellations (B23 IE3): a seat as the safety layer makes an absent one, then ended the way the cancels end it.
create temp table demo_cancel (id uuid, req uuid, trip uuid, passenger uuid, who text, label text, pin text, off integer,
  confirmed timestamptz, cancelled timestamptz, lead integer, code text, txt text) on commit drop;
insert into demo_cancel values
${rows(
  lateCancels.map((c) => [
    lit(c.id),
    lit(c.requestId),
    lit(tripId(c.trip)),
    lit(sub(c.passenger)),
    lit(c.who),
    lit(c.pickup.label),
    lit(`SRID=4326;POINT(${String(c.pickup.lon)} ${String(c.pickup.lat)})`),
    String(c.pickup.offsetS),
    lit(c.confirmedAt),
    lit(c.cancelledAt),
    String(c.leadS),
    lit(c.reasonCode),
    lit(c.reasonText),
  ]),
)};
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, status, expires_at,
  created_at)
select v.req, 'request', t.id, v.passenger, t.driver_id, v.pin::extensions.geography, v.label, 'pending',
  t.departure_at - interval '1 minute', v.confirmed - interval '8 minutes'
from demo_cancel as v join public.trips as t on t.id = v.trip;
insert into public.bookings (id, trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select v.id, t.id, v.passenger, t.driver_id, v.req, 'confirmed', v.label, v.off, t.departure_at, t.window_end_at,
  v.confirmed, t.edit_seq, t.route_duration_s - v.off, private.rules_snapshot()
from demo_cancel as v join public.trips as t on t.id = v.trip;
update public.ride_requests as r set status = 'accepted', booking_id = b.id, decided_at = b.confirmed_at + interval '2 minutes'
from public.bookings as b where b.ride_request_id = r.id and b.id in (select id from demo_cancel);
update public.conversations as c set opened_at = b.confirmed_at from public.bookings as b
where b.id = c.booking_id and b.id in (select id from demo_cancel);
-- The seat counts as taken until it is given back, so end_booking's release leaves the trip's count where it was.
update public.trips as t set seats_booked = t.seats_booked + 1 where t.id in (select trip from demo_cancel);
select private.end_booking(v.id,
  (case v.who when 'passenger' then 'cancelled_by_passenger' else 'cancelled_by_driver' end)::public.booking_status,
  (case v.who when 'passenger' then 'member_choice' else 'trip_cancelled' end)::public.cancel_reason,
  v.txt, true, v.cancelled)
from demo_cancel as v;
-- A driver's late cancellation of the trip itself (03 §4.2): its time, its reason and its late flag.
update public.trips as t set cancelled_at = v.cancelled, cancel_reason_code = v.code::public.cancel_reason,
  cancel_reason_text = v.txt, late_cancel = true
from demo_cancel as v where t.id = v.trip and v.who = 'driver';
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, reason_text, status, created_at)
select case v.who when 'passenger' then v.passenger else t.driver_id end, v.who::public.trip_role, 'late_cancel', v.trip,
  case v.who when 'passenger' then v.id end, v.lead, v.txt, 'confirmed', v.cancelled
from demo_cancel as v join public.trips as t on t.id = v.trip;
`);
  return out.join('\n');
}
